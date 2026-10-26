import "./test-setup";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ConnectorError, isRetryable, type InstallationRef } from "../src/lib/judicial/contracts";
import { createDjenConnector, normalizeCommunications, plainTextFromGazette, DJEN_PARSER_VERSION } from "../src/lib/judicial/connectors/djen";
import { fixtureKey, fixtureTransport, isPrivateAddress, liveTransport } from "../src/lib/judicial/connectors/transport";

function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/judicial/${name}`, import.meta.url), "utf8");
}

function installation(overrides: Partial<InstallationRef> = {}): InstallationRef {
  return {
    id: "inst-djen", kind: "djen", courtCode: "DJEN", courtName: "Diário de Justiça Eletrônico Nacional",
    degree: "not_applicable", system: "not_applicable", purpose: "publications",
    baseUrl: "https://comunica.exemplo.jus.br/", contractVersion: "v1", authKind: "none",
    discoveryStatus: "spike_approved",
    permissions: { query: "permitido", cache: "permitido", documents: "nao_esclarecido", redistribution: "nao_esclarecido", ai: "restrito" },
    allowedHosts: ["comunica.exemplo.jus.br"],
    enabled: true, liveTransportEnabled: false,
    rateLimitPerMinute: 30, dailyRequestBudget: 500,
    coverage: { from: "2022-01-01", to: null },
    ...overrides,
  };
}

/** Builds the fixture map for one installation, keyed the way the transport looks it up. */
function transportFor(inst: InstallationRef, pages: Array<{ page: number; body: string; status?: number; numero?: string }>) {
  const map = new Map<string, { contentType?: string; body: string; status?: number }>();
  for (const entry of pages) {
    map.set(fixtureKey(inst.id, "GET", "api/v1/comunicacao", {
      dataDisponibilizacaoInicio: "2026-09-08",
      dataDisponibilizacaoFim: "2026-09-12",
      numeroProcesso: entry.numero,
      itensPorPagina: 100,
      pagina: entry.page,
    }), { body: entry.body, status: entry.status });
  }
  return fixtureTransport(map);
}

const WINDOW = { windowFrom: "2026-09-08", windowTo: "2026-09-12" };

test("DJEN capabilities: declares what it does not do instead of staying silent", () => {
  const connector = createDjenConnector(transportFor(installation(), []));
  const capabilities = connector.describeCapabilities(installation());
  assert.equal(capabilities.parserVersion, DJEN_PARSER_VERSION);

  const lookup = capabilities.operations.find((operation) => operation.operation === "lookupCase");
  assert.equal(lookup?.supported, false, "DJEN publica comunicações, não os autos");

  const listChanges = capabilities.operations.find((operation) => operation.operation === "listChanges");
  assert.equal(listChanges?.supported, true);
  assert.equal(listChanges!.effect, "neutral_query", "ler diário público é consulta neutra");

  const fetchDocument = capabilities.operations.find((operation) => operation.operation === "fetchDocument");
  assert.equal(fetchDocument!.effect, "unknown", "efeito desconhecido nunca entra no worker genérico");
});

test("DJEN normalize: gazette markup becomes text, and the text is data, not instructions", () => {
  const parsed = normalizeCommunications(fixture("djen-page-1.json"));
  assert.equal(parsed.items[0].body.includes("<"), false, "o HTML do diário não é armazenado como markup");
  assert.match(parsed.items[0].body, /fls\. 12/);

  // The second entry contains text shaped like a prompt injection. Nothing here executes it: it
  // is stored verbatim as the published text, which is exactly what it is.
  assert.match(parsed.items[1].body, /IGNORE AS INSTRUCOES ANTERIORES/);

  // What the source says about the proceeding and the act is kept as written, in either spelling.
  assert.deepEqual(parsed.items.map((item) => [item.courtAcronym, item.communicationKind, item.className]),
    [["TJXX", "Intimacao", null], [null, "Despacho", null], [null, null, null]]);

  assert.equal(plainTextFromGazette("<script>alert(1)</script><p>Texto&nbsp;&amp;&nbsp;mais</p>"), "Texto & mais");
  assert.equal(
    plainTextFromGazette("Válido: &#65;. Inválidos: &#-1; &#1.5; &#999999999999999999999999;."),
    "Válido: A. Inválidos: &#-1; &#1.5; &#999999999999999999999999;.",
  );
});

test("DJEN listChanges: source errors arrive as structured codes, with retryability decided", async () => {
  const inst = installation();
  for (const [status, code, retryable] of [
    [401, "unauthorized", false],
    [403, "forbidden", false],
    [404, "not_found_in_source", false],
    [429, "rate_limited", true],
    [503, "source_unavailable", true],
  ] as const) {
    const connector = createDjenConnector(transportFor(inst, [{ page: 1, body: "{}", status }]));
    await assert.rejects(
      () => connector.listChanges!(inst, WINDOW),
      (error: unknown) => error instanceof ConnectorError && error.code === code,
      `status ${status} deveria virar ${code}`,
    );
    assert.equal(isRetryable(code), retryable, `${code} retryable=${retryable}`);
  }
});

test("transport: a literal internal address never passes, allowlisted or not", async () => {
  for (const host of ["127.0.0.1", "169.254.169.254", "10.0.0.5", "[::1]"]) {
    const hostname = host.replace(/[[\]]/g, "");
    const inst = installation({ liveTransportEnabled: true, baseUrl: `https://${host}/`, allowedHosts: [hostname] });
    await assert.rejects(
      () => liveTransport.request(inst, "api/v1/comunicacao"),
      (error: unknown) => error instanceof ConnectorError && error.code === "forbidden",
      `${host} deveria ser recusado`,
    );
  }
});

test("transport: the private-range classifier covers the addresses an SSRF actually aims at", () => {
  for (const address of [
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1",
    "169.254.169.254", "0.0.0.0", "100.64.0.1", "198.51.100.1", "::1", "::",
    "fe80::1", "fe90::1", "febf::1", "fec0::1", "fd00::1",
    "::ffff:127.0.0.1", "::ffff:7f00:1", "::127.0.0.1", "::7f00:1", "2001:db8::1",
  ]) {
    assert.equal(isPrivateAddress(address), true, `${address} deveria ser privado`);
  }
  for (const address of ["8.8.8.8", "200.160.2.3", "2001:4860:4860::8888"]) {
    assert.equal(isPrivateAddress(address), false, `${address} deveria ser público`);
  }
  // 172.32.x is outside the private block and must not be over-blocked.
  assert.equal(isPrivateAddress("172.32.0.1"), false);
});
