// No "./test-setup" here: it opens the PostgreSQL fixture, and nothing in the connector layer
// touches a database or a server-only module.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ConnectorError, isRetryable, normalizedCaseSchema, type InstallationRef } from "../src/lib/judicial/contracts";
import { connectorFor, hasConnectorFor } from "../src/lib/judicial/connectors";
import { connectorSupports, tracksCaseMovements } from "../src/lib/judicial/connectors";
import {
  createMniConnector, extractSoapEnvelope, minimizeConsultarProcessoEnvelope, normalizeConsultarProcesso, MNI_PARSER_VERSION,
} from "../src/lib/judicial/connectors/mni";
import { courtTimeZone, isoInZone, resolveEventInstant, utcToZonedTime, zonedTimeToUtc } from "../src/lib/judicial/normalization/dates";
import { movementFingerprint } from "../src/lib/judicial/normalization/fingerprint";
import { fixtureKey, fixtureTransport, type Transport, type TransportRequestInit } from "../src/lib/judicial/connectors/transport";

const CNJ = "00000014020268172001";
const SEALED_CNJ = "00000022520268172001";
const BASE_URL = "https://pjemni.exemplo.jus.br/1g/servico-intercomunicacao-2.2.2";
const XOP_CONTENT_TYPE = 'multipart/related; type="application/xop+xml"; boundary="uuid:0b6c1f0e-test"; start="<root.message@cxf.apache.org>"; start-info="text/xml"';

function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/judicial/${name}`, import.meta.url), "utf8").trim();
}

/** The MIME framing CXF puts around the envelope, as observed on the real endpoint. */
function multipart(envelope: string, eol = "\r\n"): string {
  return [
    "",
    "--uuid:0b6c1f0e-test",
    'Content-Type: application/xop+xml; charset=UTF-8; type="text/xml"',
    "Content-Transfer-Encoding: binary",
    "Content-ID: <root.message@cxf.apache.org>",
    "",
    envelope,
    "--uuid:0b6c1f0e-test--",
  ].join(eol);
}

function installation(overrides: Partial<InstallationRef> = {}): InstallationRef {
  return {
    id: "inst-tjpe-1g", kind: "mni", courtCode: "TJPE", courtName: "Tribunal de Justiça de Pernambuco",
    degree: "first", system: "pje", purpose: "case_tracking",
    baseUrl: BASE_URL, contractVersion: "MNI 2.2.2", authKind: "none",
    discoveryStatus: "documented",
    permissions: { query: "nao_esclarecido", cache: "nao_esclarecido", documents: "nao_esclarecido", redistribution: "nao_esclarecido", ai: "nao_esclarecido" },
    allowedHosts: ["pjemni.exemplo.jus.br"],
    enabled: false, liveTransportEnabled: false,
    rateLimitPerMinute: 5, dailyRequestBudget: 200,
    coverage: { from: null, to: null },
    ...overrides,
  };
}

type Answer = { contentType?: string; body: string; status?: number };

function transportFor(inst: InstallationRef, answers: Record<string, Answer>): Transport {
  const map = new Map<string, Answer>();
  for (const [operationKey, answer] of Object.entries(answers)) {
    map.set(fixtureKey(inst.id, "POST", "", undefined, operationKey), answer);
  }
  return fixtureTransport(map);
}

/** Records what the connector asked the transport for, then answers from the fixtures. */
function recording(inner: Transport) {
  const calls: Array<{ path: string; init: TransportRequestInit }> = [];
  const transport: Transport = {
    mode: "fixture",
    async request(inst, path, init = {}) {
      calls.push({ path, init });
      return inner.request(inst, path, init);
    },
  };
  return { transport, calls };
}

async function connectorError(run: () => unknown): Promise<ConnectorError> {
  try {
    await run();
  } catch (error) {
    assert.ok(error instanceof ConnectorError, `esperava ConnectorError, veio ${String(error)}`);
    return error;
  }
  assert.fail("esperava ConnectorError");
}

test("MNI capabilities: one neutral query and an honest list of what it does not do", () => {
  const connector = createMniConnector(transportFor(installation(), {}));
  assert.equal(connector.kind, "mni");
  const capabilities = connector.describeCapabilities(installation());
  assert.equal(capabilities.parserVersion, MNI_PARSER_VERSION);
  assert.equal(capabilities.requiresConnection, false);
  assert.equal(connector.describeCapabilities(installation({ authKind: "delegated_lawyer" })).requiresConnection, true);

  const byOperation = new Map(capabilities.operations.map((operation) => [operation.operation, operation]));
  assert.equal(byOperation.get("lookupCase")?.supported, true);
  assert.equal(byOperation.get("lookupCase")?.effect, "neutral_query");
  for (const operation of ["listChanges", "fetchPublication", "fetchDocument"] as const) {
    assert.equal(byOperation.get(operation)?.supported, false, operation);
    assert.ok(byOperation.get(operation)?.notes, `${operation} explica por que não é oferecida`);
  }
  assert.match(byOperation.get("fetchDocument")!.notes!, /não devolve documentos/);
  assert.match(byOperation.get("fetchDocument")!.notes!, /autenticado/);
  assert.equal(connector.listChanges, undefined);
  assert.equal(connector.fetchDocument, undefined);
  assert.equal(connector.health, undefined, "não há verificação de saúde sem consultar um processo real");
});

test("MNI is resolved by the connector factory", () => {
  assert.equal(hasConnectorFor("mni"), true);
  assert.equal(connectorFor(installation(), transportFor(installation(), {})).kind, "mni");
});

test("extractSoapEnvelope reads the XOP root part with CRLF or LF, and a bare envelope", () => {
  const envelope = fixture("mni-tjpe-processo.xml");
  assert.equal(extractSoapEnvelope(multipart(envelope), XOP_CONTENT_TYPE), envelope);
  assert.equal(extractSoapEnvelope(multipart(envelope, "\n"), XOP_CONTENT_TYPE), envelope);
  assert.equal(extractSoapEnvelope(`﻿${envelope}\n`, "text/xml; charset=UTF-8"), envelope);
  // An unquoted boundary and no `start` parameter: the first part is the root.
  assert.equal(extractSoapEnvelope(multipart(envelope), "multipart/related; boundary=uuid:0b6c1f0e-test"), envelope);
});

test("extractSoapEnvelope refuses what is not an envelope", async () => {
  for (const [body, contentType] of [
    ["serviço em manutenção", "text/xml"],
    ["", "text/xml"],
    [multipart("<a/>"), 'multipart/related; type="application/xop+xml"'],
    ["sem partes", XOP_CONTENT_TYPE],
    [multipart("não é xml"), XOP_CONTENT_TYPE],
  ]) {
    const error = await connectorError(() => extractSoapEnvelope(body, contentType));
    assert.equal(error.code, "schema_changed", contentType);
  }
});

test("normalizeConsultarProcesso reads the cover of the main fixture", () => {
  const { item, rejected } = normalizeConsultarProcesso(fixture("mni-tjpe-processo.xml"));
  assert.equal(rejected, 0);
  assert.equal(item.sourceRecordId, CNJ);
  assert.equal(item.identity.cnjNumber, CNJ);
  assert.equal(item.identity.nativeNumber, null);
  assert.equal(item.classCode, "7");
  assert.deepEqual(item.subjectCodes, ["12506"]);
  assert.equal(item.sourceUpdatedAt, null);
  assert.equal(item.organName, "1ª Vara Cível da Comarca Fictícia");
  assert.equal(item.filedAt, "2026-07-17T09:36:25");
  assert.equal(item.secrecyLevel, 0);
  assert.equal(item.claimValue, 1000);
  assert.equal(JSON.stringify(item).includes("DOENÇA GRAVE"), false, "prioridade revela saúde e idade da parte e não é lida");
  assert.equal(item.title, "Pessoa Fictícia 1 × Pessoa Fictícia 3");

  // Exactly name and pole for a party, name and inscription for a lawyer: no other key at all.
  assert.deepEqual(item.parties, [
    { name: "Pessoa Fictícia 1", pole: "active" },
    { name: "Pessoa Fictícia 3", pole: "passive" },
  ]);
  assert.deepEqual(item.lawyers, [
    { name: "Pessoa Fictícia 2", oab: "PE00000A" },
    { name: "Pessoa Fictícia 4", oab: null },
  ]);
  assert.doesNotThrow(() => normalizedCaseSchema.parse(item));
});

test("normalizeConsultarProcesso reads the 26 movements in chronological order", () => {
  const { item } = normalizeConsultarProcesso(fixture("mni-tjpe-processo.xml"));
  const { movements } = item;
  assert.equal(movements.length, 26);

  // The source lists 900001 (21/07) and 900002 (03/09) before the distribution of 17/07.
  assert.deepEqual(movements.slice(0, 4).map((movement) => movement.sourceMovementId), ["900003", "900004", "900005", "900001"]);
  assert.equal(movements.at(-1)?.sourceMovementId, "900026");
  for (let index = 1; index < movements.length; index += 1) {
    const [previous, current] = [movements[index - 1], movements[index]];
    assert.ok(previous.eventAt <= current.eventAt, `ordem em ${index}`);
    if (previous.eventAt === current.eventAt) {
      assert.ok(Number(previous.sourceMovementId) < Number(current.sourceMovementId), `desempate em ${index}`);
    }
  }

  const distribution = movements[0];
  assert.deepEqual(distribution, {
    sourceMovementId: "900003",
    sourceCode: "26",
    sourceText: "Distribuído por sorteio",
    tpuCode: "26",
    tpuSource: "source_declared",
    eventAt: "2026-07-17T09:36:26",
    eventPrecision: "second",
    // Local time of the court with no offset in the source: the zone is not invented.
    eventTimezone: null,
    linkedDocumentIds: [],
    secrecyLevel: null,
  });

  const injunction = movements.find((movement) => movement.sourceMovementId === "900005");
  assert.equal(injunction?.tpuCode, "339");
  assert.equal(injunction?.sourceText, "Concedida a Medida Liminar");
  assert.deepEqual(injunction?.linkedDocumentIds, ["700027"]);
  assert.equal(injunction?.secrecyLevel, 0);

  assert.equal(movements.filter((movement) => movement.linkedDocumentIds?.length).length, 12);
  assert.ok(movements.every((movement) => movement.tpuSource === "source_declared" && movement.tpuCode === movement.sourceCode));
  assert.deepEqual([...new Set(movements.map((movement) => Number(movement.tpuCode)))].sort((a, b) => a - b),
    [26, 51, 60, 85, 92, 106, 339, 985, 1051, 12142]);
});

test("normalizeConsultarProcesso never carries the parties' personal data", () => {
  const envelope = fixture("mni-tjpe-processo.xml");
  const serialized = JSON.stringify(normalizeConsultarProcesso(envelope));
  // Each value is in the fixture, so a miss below is the parser dropping it, not its absence.
  const personal = [
    "00000000001", "00000000002", "00000000003", "00000000004", // numeroDocumentoPrincipal, codigoDocumento
    "Genitora Fictícia", "19700101", "1970-01-01", "Emissor Fictício",
    "Rua Fictícia", "50000000", "Cidade Fictícia", "Sala 1", "Magistrado Fictício",
  ];
  for (const value of personal) {
    if (value !== "1970-01-01") assert.ok(envelope.includes(value), `a fixture deveria conter ${value}`);
    assert.ok(!serialized.includes(value), `dado pessoal no registro normalizado: ${value}`);
  }
  for (const key of ["numeroDocumentoPrincipal", "nomeGenitora", "dataNascimento", "endereco", "documento", "cep", "sexo"]) {
    assert.ok(!serialized.includes(key), `campo pessoal no registro normalizado: ${key}`);
  }
});

test("normalizeConsultarProcesso reads the reduced cover returned when documents were asked for", () => {
  const { item } = normalizeConsultarProcesso(fixture("mni-tjpe-sem-documentos.xml"));
  assert.equal(item.identity.cnjNumber, CNJ);
  assert.deepEqual(item.movements, []);
  assert.equal(item.parties?.[0]?.pole, "active");
});

function reply(inner: string): string {
  return '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>'
    + '<s:consultarProcessoResposta xmlns:s="http://www.cnj.jus.br/servico-intercomunicacao-2.2.2/"'
    + ' xmlns:t="http://www.cnj.jus.br/tipos-servico-intercomunicacao-2.2.2" xmlns:i="http://www.cnj.jus.br/intercomunicacao-2.2.2">'
    + inner + "</s:consultarProcessoResposta></soap:Body></soap:Envelope>";
}

test("normalizeConsultarProcesso matches namespaces, not prefixes, and reads local movements", () => {
  const { item, rejected } = normalizeConsultarProcesso(reply(
    "<t:sucesso>true</t:sucesso><t:mensagem>ok</t:mensagem><t:processo>"
    + `<i:dadosBasicos numero="${CNJ}" classeProcessual="7" nivelSigilo="0">`
    + '<i:polo polo="TC"><i:parte><i:pessoa nome="Terceiro Fictício" numeroDocumentoPrincipal="00000000009"/></i:parte></i:polo>'
    + "<i:assunto><i:codigoNacional>100</i:codigoNacional></i:assunto>"
    + '<i:assunto principal="true"><i:codigoNacional>200</i:codigoNacional></i:assunto>'
    + "<i:campoNovo>ignorado</i:campoNovo></i:dadosBasicos>"
    // Complements where the XSD puts them, directly under the movement, and a local movement.
    + '<i:movimento dataHora="20260102030405" identificadorMovimento="2"><i:complemento>Primeiro</i:complemento>'
    + '<i:complemento> Segundo\n  complemento </i:complemento>'
    + '<i:movimentoLocal codigoMovimento="50001" codigoPaiNacional="60" descricao="Expedição local"/></i:movimento>'
    // No complement at all: a neutral label with the code, never an invented description.
    + '<i:movimento dataHora="20260102030405" identificadorMovimento="10"><i:movimentoNacional codigoNacional="60"/></i:movimento>'
    + '<i:movimento dataHora="20261340000000"><i:movimentoNacional codigoNacional="60"/></i:movimento>'
    + "<i:movimento><i:movimentoNacional codigoNacional=\"60\"/></i:movimento>"
    + "</t:processo>",
  ));
  assert.equal(rejected, 2, "movimento sem data válida é contado, não descartado em silêncio");
  assert.deepEqual(item.subjectCodes, ["200", "100"], "assunto principal primeiro");
  assert.deepEqual(item.parties, [{ name: "Terceiro Fictício", pole: null }]);
  assert.equal(item.title, null);

  const [local, national] = item.movements;
  assert.equal(local.sourceMovementId, "2", "desempate numérico: 2 antes de 10");
  assert.equal(local.sourceCode, "50001");
  assert.equal(local.tpuCode, "60");
  assert.equal(local.tpuSource, "source_declared");
  assert.equal(local.sourceText, "Expedição local\nPrimeiro\nSegundo complemento");
  assert.equal(national.sourceText, "Movimento 60");
  assert.equal(national.tpuCode, "60");
});

test("normalizeConsultarProcesso: sealed or missing proceeding is not_found_in_source, never 'does not exist'", async () => {
  const error = await connectorError(() => normalizeConsultarProcesso(fixture("mni-tjpe-nao-encontrado.xml")));
  assert.equal(error.code, "not_found_in_source");
  assert.match(error.message, /não está disponível na consulta pública/);
  assert.match(error.message, /segredo de justiça/);
  assert.doesNotMatch(error.message, /não existe|inexistente|não encontrado/i);
  assert.equal(isRetryable(error.code), false);
});

test("normalizeConsultarProcesso: other refusals, faults and foreign replies", async () => {
  const refused = await connectorError(() => normalizeConsultarProcesso(reply(
    "<t:sucesso>false</t:sucesso><t:mensagem>Consulta indisponível para este órgão</t:mensagem>")));
  assert.equal(refused.code, "schema_changed");
  assert.match(refused.message, /Consulta indisponível para este órgão/);
  assert.equal(isRetryable(refused.code), false);

  const fault = await connectorError(() => normalizeConsultarProcesso(
    '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><soap:Fault>'
    + "<faultcode>soap:Server</faultcode><faultstring>Erro interno</faultstring></soap:Fault></soap:Body></soap:Envelope>"));
  assert.equal(fault.code, "source_unavailable");

  const cases: Array<[string, string]> = [
    ["outra operação", '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><x:outraResposta xmlns:x="http://www.cnj.jus.br/servico-intercomunicacao-2.2.2/"/></soap:Body></soap:Envelope>'],
    // Right local name, wrong namespace: a prefix match would have accepted it.
    ["namespace errado", '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><ns4:consultarProcessoResposta xmlns:ns4="http://exemplo.invalid/"><sucesso>true</sucesso></ns4:consultarProcessoResposta></soap:Body></soap:Envelope>'],
    ["não é SOAP", "<html><body>manutenção</body></html>"],
    ["XML quebrado", "<soap:Envelope"],
    ["prefixo não declarado", "<soap:Envelope><soap:Body/></soap:Envelope>"],
    ["DTD", '<!DOCTYPE x [<!ENTITY e "x">]>' + reply("<t:sucesso>true</t:sucesso>")],
    ["sem indicador de sucesso", reply("<t:mensagem>ok</t:mensagem>")],
    ["sucesso sem processo", reply("<t:sucesso>true</t:sucesso><t:mensagem>ok</t:mensagem>")],
  ];
  for (const [name, payload] of cases) {
    const error = await connectorError(() => normalizeConsultarProcesso(payload));
    assert.equal(error.code, "schema_changed", name);
  }
});

test("lookupCase end to end: the request sent and the record returned", async () => {
  const inst = installation();
  const envelope = fixture("mni-tjpe-processo.xml");
  const { transport, calls } = recording(transportFor(inst, {
    [`consultarProcesso:${CNJ}`]: { contentType: XOP_CONTENT_TYPE, body: multipart(envelope) },
  }));
  const connector = createMniConnector(transport);
  const result = await connector.lookupCase!(inst, { identity: { cnjNumber: CNJ, nativeNumber: null, degree: "first" } });

  assert.equal(calls.length, 1);
  const [{ path, init }] = calls;
  assert.equal(path, "", "o endereço do serviço é a própria base da instalação");
  assert.equal(init.method, "POST");
  assert.equal(init.query, undefined);
  assert.equal(init.contentType, "text/xml; charset=UTF-8");
  assert.equal(init.headers?.SOAPAction, '"http://www.cnj.jus.br/servico-intercomunicacao-2.2.2/consultarProcesso"');
  const sent = init.body;
  assert.ok(typeof sent === "string");
  assert.ok(sent.includes(`<tip:numeroProcesso>${CNJ}</tip:numeroProcesso>`));
  assert.ok(sent.includes("<tip:movimentos>true</tip:movimentos>"));
  assert.ok(sent.includes("<tip:incluirCabecalho>true</tip:incluirCabecalho>"));
  assert.ok(!sent.includes("dataReferencia"));
  assert.ok(!sent.includes("incluirDocumentos"));
  assert.doesNotMatch(sent, /idConsultante|senhaConsultante|senha|password|credential/i);
  // The request itself is well-formed XML in the namespaces of the contract.
  assert.doesNotThrow(() => extractSoapEnvelope(sent, "text/xml"));

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].identity.cnjNumber, CNJ);
  assert.equal(result.items[0].identity.degree, "first", "o grau vem da instalação");
  assert.equal(result.items[0].movements.length, 26);
  assert.equal(result.cursor, null);
  assert.equal(result.coverage.pagesFetched, 1);
  assert.equal(result.coverage.truncated, false);
  assert.equal(result.coverage.rejected, 0);
  assert.deepEqual(result.source.operation, "lookupCase");
  assert.equal(result.source.installationId, inst.id);
  assert.equal(result.source.parserVersion, MNI_PARSER_VERSION);
  assert.doesNotThrow(() => normalizedCaseSchema.parse(result.items[0]));

  // The snapshot is the envelope alone, minimised, and re-reading it gives the same record.
  assert.deepEqual(result.rawPayloads, [{ contentType: "text/xml; charset=UTF-8", body: minimizeConsultarProcessoEnvelope(envelope) }]);
  const again = connector.normalize("lookupCase", result.rawPayloads[0].body) as ReturnType<typeof normalizeConsultarProcesso>;
  assert.deepEqual(again.item.movements, result.items[0].movements);
  const secondDegree = await createMniConnector(transport).lookupCase!(installation({ degree: "second" }), {
    identity: { cnjNumber: CNJ, nativeNumber: null, degree: "first" },
  });
  assert.equal(secondDegree.items[0].identity.degree, "second");
});

test("lookupCase also reads an installation that answers plain text/xml", async () => {
  const inst = installation();
  const connector = createMniConnector(transportFor(inst, {
    [`consultarProcesso:${CNJ}`]: { contentType: "text/xml; charset=UTF-8", body: fixture("mni-tjpe-processo.xml") },
  }));
  const result = await connector.lookupCase!(inst, { identity: { cnjNumber: CNJ, nativeNumber: null, degree: "first" } });
  assert.equal(result.items[0].movements.length, 26);
});

test("lookupCase maps `since` to dataReferencia, right after the number", async () => {
  const inst = installation();
  const { transport, calls } = recording(transportFor(inst, {
    [`consultarProcesso:${CNJ}@20260721102903`]: { contentType: XOP_CONTENT_TYPE, body: multipart(fixture("mni-tjpe-processo.xml")) },
    [`consultarProcesso:${CNJ}@20260721000000`]: { contentType: XOP_CONTENT_TYPE, body: multipart(fixture("mni-tjpe-processo.xml")) },
  }));
  const connector = createMniConnector(transport);
  const identity = { cnjNumber: CNJ, nativeNumber: null, degree: "first" as const };

  await connector.lookupCase!(inst, { identity, since: "2026-07-21T10:29:03" });
  assert.ok(String(calls[0].init.body).includes(
    `<tip:numeroProcesso>${CNJ}</tip:numeroProcesso>\n<tip:dataReferencia>20260721102903</tip:dataReferencia>\n<tip:movimentos>`));
  await connector.lookupCase!(inst, { identity, since: "2026-07-21" });
  assert.ok(String(calls[1].init.body).includes("<tip:dataReferencia>20260721000000</tip:dataReferencia>"));

  // An instant with an offset would need the court's zone to convert; it is refused, not guessed.
  for (const since of ["2026-07-21T10:29:03Z", "2026-07-21T10:29:03-03:00", "ontem", ""]) {
    const error = await connectorError(() => connector.lookupCase!(inst, { identity, since }));
    assert.equal(error.code, "unsupported", since);
  }
  assert.equal(calls.length, 2, "nenhuma requisição sai com data de referência inválida");
});

test("lookupCase refuses a missing or malformed CNJ number before any request", async () => {
  const inst = installation();
  const { transport, calls } = recording(transportFor(inst, {}));
  const connector = createMniConnector(transport);
  for (const cnjNumber of [null, "", "123", "0000001-40.2026.8.17.2001", `${CNJ}1`, "0000001402026817200x"]) {
    const error = await connectorError(() => connector.lookupCase!(inst, {
      identity: { cnjNumber, nativeNumber: "legado-1", degree: "first" },
    }));
    assert.equal(error.code, "unsupported", String(cnjNumber));
    assert.match(error.message, /número CNJ/);
  }
  assert.equal(calls.length, 0);
});

test("lookupCase: not found keeps the snapshot and the careful message", async () => {
  const inst = installation();
  const envelope = fixture("mni-tjpe-nao-encontrado.xml");
  const connector = createMniConnector(transportFor(inst, {
    [`consultarProcesso:${SEALED_CNJ}`]: { contentType: XOP_CONTENT_TYPE, body: multipart(envelope) },
  }));
  const error = await connectorError(() => connector.lookupCase!(inst, {
    identity: { cnjNumber: SEALED_CNJ, nativeNumber: null, degree: "first" },
  }));
  assert.equal(error.code, "not_found_in_source");
  assert.match(error.message, /segredo de justiça/);
  // A reply with no party in it comes out of the minimiser as it went in.
  assert.deepEqual(error.rawPayload, { contentType: "text/xml; charset=UTF-8", body: envelope });
  assert.deepEqual(error.rawPayloads, [error.rawPayload]);
});

test("lookupCase: a different proceeding or an unreadable body is schema_changed with the bytes attached", async () => {
  const inst = installation();
  const connector = createMniConnector(transportFor(inst, {
    [`consultarProcesso:${SEALED_CNJ}`]: { contentType: XOP_CONTENT_TYPE, body: multipart(fixture("mni-tjpe-processo.xml")) },
    [`consultarProcesso:${CNJ}`]: { contentType: "text/html", body: "<html>manutenção</html>" },
  }));
  const other = await connectorError(() => connector.lookupCase!(inst, {
    identity: { cnjNumber: SEALED_CNJ, nativeNumber: null, degree: "first" },
  }));
  assert.equal(other.code, "schema_changed");
  assert.match(other.message, /processo diferente/);
  assert.ok(other.rawPayload?.body.includes("consultarProcessoResposta"));
  // The bytes kept for diagnosis are the minimised envelope, on the error path too.
  assert.doesNotMatch(other.rawPayload?.body ?? "", /0000000000\d|Genitora|Rua Fictícia|DOENÇA/);
  // The message never quotes the payload, which holds the parties' personal data.
  assert.doesNotMatch(other.message, /Fictícia|0000000000\d/);

  const html = await connectorError(() => connector.lookupCase!(inst, {
    identity: { cnjNumber: CNJ, nativeNumber: null, degree: "first" },
  }));
  assert.equal(html.code, "schema_changed");
  assert.equal(html.rawPayload?.body, "<html>manutenção</html>");
});

test("lookupCase: HTTP failures keep the transport's structured code", async () => {
  const inst = installation();
  const identity = { cnjNumber: CNJ, nativeNumber: null, degree: "first" as const };
  for (const [status, code, retryable] of [[500, "source_unavailable", true], [503, "source_unavailable", true], [429, "rate_limited", true], [403, "forbidden", false]] as const) {
    const connector = createMniConnector(transportFor(inst, { [`consultarProcesso:${CNJ}`]: { body: "", status } }));
    const error = await connectorError(() => connector.lookupCase!(inst, { identity }));
    assert.equal(error.code, code, String(status));
    assert.equal(isRetryable(error.code), retryable, String(status));
  }
});

test("normalize refuses operations this connector has no parser for", async () => {
  const connector = createMniConnector(transportFor(installation(), {}));
  const error = await connectorError(() => connector.normalize("listChanges", "{}"));
  assert.equal(error.code, "unsupported");
});

/** Every personal value and label the main fixture carries, and the names of the fields they sit in. */
const PERSONAL_VALUES = [
  "00000000001", "00000000002", "00000000003", "00000000004", // numeroDocumentoPrincipal, codigoDocumento
  "Genitora Fictícia", "19700101", "Emissor Fictício",
  "Rua Fictícia", "50000000", "Cidade Fictícia", "Sala 1", "Centro",
  "DOENÇA GRAVE", "PESSOA IDOSA", "JUÍZO 100% DIGITAL",
];
const PERSONAL_FIELDS = [
  "numeroDocumentoPrincipal", "codigoDocumento", "nomeGenitora", "dataNascimento", "emissorDocumento",
  "tipoDocumento", "endereco", "logradouro", "bairro", "cidade", "cep", "sexo", "nacionalidade", "prioridade",
];

test("minimizeConsultarProcessoEnvelope removes the parties' personal data and nothing the parser reads", () => {
  const envelope = fixture("mni-tjpe-processo.xml");
  const minimised = minimizeConsultarProcessoEnvelope(envelope);

  for (const value of PERSONAL_VALUES) {
    assert.ok(envelope.includes(value), `a fixture deveria conter ${value}`);
    assert.ok(!minimised.includes(value), `dado pessoal no envelope minimizado: ${value}`);
  }
  for (const field of PERSONAL_FIELDS) {
    assert.ok(envelope.includes(field), `a fixture deveria conter ${field}`);
    assert.ok(!minimised.includes(field), `campo pessoal no envelope minimizado: ${field}`);
  }

  // What the product shows is still there, under the prefixes the court's marshaller chose.
  assert.ok(minimised.includes('<ns2:pessoa nome="Pessoa Fictícia 1" tipoPessoa="fisica"></ns2:pessoa>'));
  assert.ok(minimised.includes('<ns2:advogado nome="Pessoa Fictícia 2" inscricao="PE00000A" intimacao="false" tipoRepresentante="A"/>'));
  assert.ok(minimised.includes('<ns2:advogado nome="Pessoa Fictícia 4" intimacao="false" tipoRepresentante="P"></ns2:advogado>'));
  assert.ok(minimised.includes("Magistrado Fictício"), "o magistrado atuante é mantido");
  assert.ok(minimised.includes('xmlns:ns2="http://www.cnj.jus.br/intercomunicacao-2.2.2"'));

  // Stored snapshots stay re-readable: the same record comes out of both.
  assert.deepEqual(normalizeConsultarProcesso(minimised), normalizeConsultarProcesso(envelope));
  // And minimising what is already minimal changes nothing.
  assert.equal(minimizeConsultarProcessoEnvelope(minimised), minimised);
});

test("minimizeConsultarProcessoEnvelope keeps the other fixtures readable and escapes what it writes", () => {
  for (const name of ["mni-tjpe-sem-documentos.xml", "mni-tjpe-nao-encontrado.xml"]) {
    const envelope = fixture(name);
    const minimised = minimizeConsultarProcessoEnvelope(envelope);
    if (name.includes("nao-encontrado")) assert.equal(minimised, envelope);
    else assert.deepEqual(normalizeConsultarProcesso(minimised), normalizeConsultarProcesso(envelope));
  }

  const tricky = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<a:root xmlns:a="urn:a" xmlns="urn:b" note="x &lt; &quot;y&quot; &amp; z">',
    "<!-- comentário -->",
    "<texto>1 &lt; 2 &amp; <![CDATA[<b> & c]]></texto>",
    '<polo polo="AT"><parte intimacaoPendente="0" cpf="1"><pessoa nome="A &amp; B" tipoPessoa="fisica" cpf="2">',
    "<pessoaVinculada nome=\"Filho\"/>texto solto</pessoa><interesse>dado novo</interesse></parte></polo>",
    "<prioridade>IDOSO</prioridade><vazio/>",
    "</a:root>",
  ].join("");
  assert.equal(
    minimizeConsultarProcessoEnvelope(tricky),
    '<a:root xmlns:a="urn:a" xmlns="urn:b" note="x &lt; &quot;y&quot; &amp; z">'
      + "<texto>1 &lt; 2 &amp; &lt;b&gt; &amp; c</texto>"
      + '<polo polo="AT"><parte intimacaoPendente="0"><pessoa nome="A &amp; B" tipoPessoa="fisica"></pessoa></parte></polo>'
      + "<vazio/></a:root>",
  );
});

test("minimizeConsultarProcessoEnvelope refuses what it cannot parse instead of passing it through", async () => {
  for (const payload of ["", "não é xml", "<a><b></a>", '<!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>']) {
    const error = await connectorError(() => minimizeConsultarProcessoEnvelope(payload));
    assert.equal(error.code, "schema_changed", payload);
  }
});

test("lookupCase hands over the minimised envelope, never the cover as the court sent it", async () => {
  const inst = installation();
  const envelope = fixture("mni-tjpe-processo.xml");
  const connector = createMniConnector(transportFor(inst, {
    [`consultarProcesso:${CNJ}`]: { contentType: XOP_CONTENT_TYPE, body: multipart(envelope) },
  }));
  const result = await connector.lookupCase!(inst, { identity: { cnjNumber: CNJ, nativeNumber: null, degree: "first" } });

  assert.equal(result.rawPayloads.length, 1);
  const stored = result.rawPayloads[0].body;
  assert.equal(stored, minimizeConsultarProcessoEnvelope(envelope));
  for (const value of [...PERSONAL_VALUES, ...PERSONAL_FIELDS]) {
    assert.ok(!stored.includes(value), `dado pessoal no payload a armazenar: ${value}`);
  }
  // The record returned is the one the stored bytes normalize to.
  assert.deepEqual(result.items[0].movements, normalizeConsultarProcesso(stored).item.movements);
  assert.equal(result.items[0].movements.length, 26);
});

test("lookupCase attaches nothing to an error whose body cannot be minimised", async () => {
  const inst = installation();
  const connector = createMniConnector(transportFor(inst, {
    // A multipart package with no declared boundary: not an envelope, and not XML either.
    [`consultarProcesso:${CNJ}`]: { contentType: "multipart/related", body: multipart(fixture("mni-tjpe-processo.xml")) },
  }));
  const error = await connectorError(() => connector.lookupCase!(inst, {
    identity: { cnjNumber: CNJ, nativeNumber: null, degree: "first" },
  }));
  assert.equal(error.code, "schema_changed");
  assert.equal(error.rawPayload, undefined);
  assert.equal(error.rawPayloads, undefined);
});

test("connectorSupports answers from the connector's declared capabilities, not from the kind", () => {
  const mni = installation();
  assert.equal(connectorSupports(mni, "lookupCase"), true);
  assert.equal(connectorSupports(mni, "listChanges"), false);
  assert.equal(tracksCaseMovements(mni), true);
  assert.equal(tracksCaseMovements(installation({ purpose: "publications" })), false);

  const djen = installation({ kind: "djen", purpose: "publications" });
  assert.equal(connectorSupports(djen, "listChanges"), true);
  assert.equal(connectorSupports(djen, "lookupCase"), false);
  assert.equal(tracksCaseMovements(djen), false);
  assert.equal(connectorSupports(installation({ kind: "ckan" }), "lookupCase"), false);
});

test("court time zones: an explicit map, and no guess for a court that is not in it", () => {
  assert.equal(courtTimeZone("TJPE"), "America/Recife");
  assert.equal(courtTimeZone(" tjpe "), "America/Recife");
  assert.equal(courtTimeZone("TJAC"), null);
  assert.equal(courtTimeZone(""), null);
});

test("zonedTimeToUtc converts a court's wall clock with the zone's own offset", () => {
  // America/Recife is UTC-3 all year.
  assert.equal(zonedTimeToUtc("2026-07-17T09:36:26", "America/Recife"), "2026-07-17T12:36:26Z");
  assert.equal(zonedTimeToUtc("2026-12-31T22:30:00", "America/Recife"), "2027-01-01T01:30:00Z");
  assert.equal(zonedTimeToUtc("2026-07-17T09:36", "America/Recife"), "2026-07-17T12:36:00Z");
  // A date with no time is that day's midnight in the zone, not in UTC.
  assert.equal(zonedTimeToUtc("2026-07-17", "America/Recife"), "2026-07-17T03:00:00Z");

  // The offset is not a constant: other zones, and daylight saving where a zone had it.
  assert.equal(zonedTimeToUtc("2026-07-17T09:36:26", "America/Rio_Branco"), "2026-07-17T14:36:26Z");
  assert.equal(zonedTimeToUtc("2026-07-17T09:36:26", "America/Manaus"), "2026-07-17T13:36:26Z");
  assert.equal(zonedTimeToUtc("2018-01-15T12:00:00", "America/Sao_Paulo"), "2018-01-15T14:00:00Z");
  assert.equal(zonedTimeToUtc("2018-07-15T12:00:00", "America/Sao_Paulo"), "2018-07-15T15:00:00Z");
  // Around the change itself: 2018-11-04 00:00 did not exist in São Paulo, 23:59 the day before did.
  assert.equal(zonedTimeToUtc("2018-11-03T23:59:59", "America/Sao_Paulo"), "2018-11-04T02:59:59Z");
  assert.equal(zonedTimeToUtc("2018-11-04T01:00:00", "America/Sao_Paulo"), "2018-11-04T03:00:00Z");

  for (const invalid of ["", "17/07/2026", "2026-02-30T10:00:00", "2026-07-17T25:00:00", "2026-07-17T09:36:26-03:00"]) {
    assert.equal(zonedTimeToUtc(invalid, "America/Recife"), null, invalid);
  }
  assert.equal(zonedTimeToUtc("2026-07-17T09:36:26", "Lugar/Inexistente"), null);
});

test("utcToZonedTime and isoInZone read an instant back in the court's clock", () => {
  assert.equal(utcToZonedTime("2026-07-17T12:36:26Z", "America/Recife"), "2026-07-17T09:36:26");
  assert.equal(utcToZonedTime("2027-01-01T01:30:00.000Z", "America/Recife"), "2026-12-31T22:30:00");
  assert.equal(utcToZonedTime(Date.parse("2026-07-17T00:10:00Z"), "America/Recife"), "2026-07-16T21:10:00");
  assert.equal(utcToZonedTime("não é data", "America/Recife"), null);
  assert.equal(utcToZonedTime("2026-07-17T12:36:26Z", "Lugar/Inexistente"), null);

  assert.equal(isoInZone("2026-07-17T12:36:26.000Z", "America/Recife"), "2026-07-17T09:36:26-03:00");
  assert.equal(isoInZone("2018-01-15T14:00:00Z", "America/Sao_Paulo"), "2018-01-15T12:00:00-02:00");
  assert.equal(isoInZone("2026-07-17T12:36:26Z", "UTC"), "2026-07-17T12:36:26+00:00");
  assert.equal(isoInZone("2026-07-17T12:36:26Z", "Lugar/Inexistente"), null);

  // Round trip over every movement of the fixture.
  for (const movement of normalizeConsultarProcesso(fixture("mni-tjpe-processo.xml")).item.movements) {
    const utc = zonedTimeToUtc(movement.eventAt, "America/Recife");
    assert.ok(utc, movement.eventAt);
    assert.equal(utcToZonedTime(utc, "America/Recife"), movement.eventAt);
    assert.equal(Date.parse(utc) - Date.parse(`${movement.eventAt}Z`), 3 * 3_600_000);
  }
});

test("resolveEventInstant: local time needs the court's zone, a stated offset is kept", () => {
  assert.deepEqual(resolveEventInstant("2026-07-17T09:36:26", null, "America/Recife"), { utc: "2026-07-17T12:36:26Z", zone: "America/Recife" });
  assert.deepEqual(resolveEventInstant("2026-07-17", null, "America/Recife"), { utc: "2026-07-17T03:00:00Z", zone: "America/Recife" });
  // No mapped zone: no answer, so the caller refuses the record instead of storing a guess.
  assert.equal(resolveEventInstant("2026-07-17T09:36:26", null, null), null);
  // The source's own offset wins over the court's zone.
  assert.deepEqual(resolveEventInstant("2026-07-17T09:36:26", "-04:00", "America/Recife"), { utc: "2026-07-17T13:36:26Z", zone: "-04:00" });
  assert.deepEqual(resolveEventInstant("2026-07-17T09:36", "Z", null), { utc: "2026-07-17T09:36:00Z", zone: "Z" });
  assert.equal(resolveEventInstant("lixo", null, "America/Recife"), null);
});

test("movementFingerprint: the source id when there is one, stable fields otherwise", () => {
  const base = { sourceMovementId: "900001", eventAt: "2026-07-21T10:29:03", sourceCode: "12142", sourceText: "Alterada a parte" };
  assert.deepEqual(movementFingerprint(base), movementFingerprint({ ...base, sourceText: "outro texto", eventAt: "2026-01-01" }));
  assert.equal(movementFingerprint(base).strategy, "source_id");
  assert.notEqual(movementFingerprint(base).value, movementFingerprint({ ...base, sourceMovementId: "900002" }).value);

  const anonymous = { ...base, sourceMovementId: null };
  assert.equal(movementFingerprint(anonymous).strategy, "stable_fields");
  assert.equal(movementFingerprint(anonymous).value, movementFingerprint({ ...anonymous, sourceText: "  alterada   a PARTE " }).value);
  for (const changed of [{ eventAt: "2026-07-21T10:29:04" }, { sourceCode: "60" }, { sourceText: "Alterada a classe" }]) {
    assert.notEqual(movementFingerprint(anonymous).value, movementFingerprint({ ...anonymous, ...changed }).value);
  }

  const prints = normalizeConsultarProcesso(fixture("mni-tjpe-processo.xml")).item.movements.map((movement) => movementFingerprint(movement).value);
  assert.equal(new Set(prints).size, 26, "nenhum andamento da amostra colide com outro");
});
