import { testDb } from "./test-setup";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

import type { WorkspaceContext } from "../src/lib/application/context";
import { CapabilityError } from "../src/lib/capabilities/errors";
import { CASE_NOT_AVAILABLE_MESSAGE } from "../src/lib/judicial/contracts";
import { runCapability } from "../src/lib/agent-tools";
import * as judicial from "../src/lib/application/judicial-service";
import { upsertInstallation } from "../src/lib/judicial/repositories/installations";
import { createCaseLink, unlinkCase } from "../src/lib/judicial/repositories/links";
import { listSubscriptions } from "../src/lib/judicial/repositories/subscriptions";
import { enqueueJob, findJob } from "../src/lib/judicial/jobs/queue";
import { scheduleDueSubscriptions } from "../src/lib/judicial/jobs/scheduler";
import { processNextJudicialJob } from "../src/lib/judicial/jobs/collector";
import { fixtureKey } from "../src/lib/judicial/connectors/transport";
import { setFixtureTransport, resetTransport, minimizeConsultarProcessoEnvelope, MNI_PARSER_VERSION } from "../src/lib/judicial/connectors";
import { openModules } from "./support/open-module";

/** The proceeding of the sanitized sample. The link has to carry this number: the connector refuses a reply about another one. */
const CNJ = "00000014020268172001";
const XOP_CONTENT_TYPE = 'multipart/related; type="application/xop+xml"; boundary="uuid:0b6c1f0e-test"; start="<root.message@cxf.apache.org>"; start-info="text/xml"';
/** Newest movement of the sample is 2026-12-04 19:06:33 in Recife; the next lookup re-reads two days before it. */
const SINCE_AFTER_FIRST = "20261202190633";
/** After the extra movement below (2026-12-10 10:15:00) is stored. */
const SINCE_AFTER_EXTRA = "20261208101500";

const PERSONAL = [
  "00000000001", "00000000002", "00000000003", "00000000004",
  "Genitora Fictícia", "19700101", "Emissor Fictício", "Rua Fictícia", "50000000", "Cidade Fictícia", "Sala 1",
  "DOENÇA GRAVE", "PESSOA IDOSA",
  "numeroDocumentoPrincipal", "codigoDocumento", "nomeGenitora", "dataNascimento", "endereco", "prioridade",
];

function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/judicial/${name}`, import.meta.url), "utf8").trim();
}

/** The MIME framing CXF puts around the envelope, as in judicial-mni.test.ts. */
function multipart(envelope: string): string {
  return [
    "",
    "--uuid:0b6c1f0e-test",
    'Content-Type: application/xop+xml; charset=UTF-8; type="text/xml"',
    "Content-Transfer-Encoding: binary",
    "Content-ID: <root.message@cxf.apache.org>",
    "",
    envelope,
    "--uuid:0b6c1f0e-test--",
  ].join("\r\n");
}

const FULL = fixture("mni-tjpe-processo.xml");
const NOT_FOUND = fixture("mni-tjpe-nao-encontrado.xml");
const EXTRA_TEXT = "Expedição de novo documento.";
/** The same proceeding one movement later, as the court would answer a later lookup. */
const WITH_EXTRA = FULL.replace(
  "</processo>",
  `<ns2:movimento dataHora="20261210101500" identificadorMovimento="900099"><ns2:movimentoNacional codigoNacional="60"><ns2:complemento>${EXTRA_TEXT}</ns2:complemento></ns2:movimentoNacional></ns2:movimento></processo>`,
);
assert.notEqual(WITH_EXTRA, FULL);

type Seed = { officeA: string; officeB: string; lawyerA: string; lawyerB: string; caseA: string; caseB: string };

async function seed(): Promise<Seed> {
  const officeA = randomUUID();
  const officeB = randomUUID();
  const lawyerA = randomUUID();
  const lawyerB = randomUUID();

  await testDb.prepare("INSERT INTO user (id, email, name) VALUES (?, ?, ?), (?, ?, ?)").run(
    lawyerA, `a-${randomUUID()}@alfa.test`, "Advogada Alfa",
    lawyerB, `b-${randomUUID()}@beta.test`, "Advogado Beta",
  );
  await testDb.prepare("INSERT INTO office (id, name) VALUES (?, ?), (?, ?)").run(officeA, "Alfa Advocacia", officeB, "Beta Advocacia");
  await testDb.prepare("INSERT INTO office_member (id, office_id, user_id) VALUES (?, ?, ?), (?, ?, ?)").run(
    randomUUID(), officeA, lawyerA,
    randomUUID(), officeB, lawyerB,
  );
  await openModules(officeA, ["publications"]);
  await openModules(officeB, ["publications"]);

  const caseA = randomUUID();
  const caseB = randomUUID();
  await testDb.prepare("INSERT INTO vault_case (id, office_id, name, created_by) VALUES (?, ?, ?, ?), (?, ?, ?, ?)").run(
    caseA, officeA, `Caso Alfa ${caseA.slice(0, 6)}`, lawyerA,
    caseB, officeB, `Caso Beta ${caseB.slice(0, 6)}`, lawyerB,
  );

  return { officeA, officeB, lawyerA, lawyerB, caseA, caseB };
}

function context(officeId: string, userId: string): WorkspaceContext {
  return { officeId, userId };
}

/** The queue and the due subscriptions are global, so each test starts from none pending. */
async function clearQueue() {
  await testDb.exec("UPDATE judicial_sync_job SET status = 'cancelled', lease_owner = NULL, lease_until = 0 WHERE status IN ('queued','running')");
  await testDb.exec("UPDATE judicial_subscription SET status = 'cancelled' WHERE status = 'active'");
}

/** Two lookups in the same instant are what the minimum spacing stops; ingestion tests clear the ledger between runs. */
async function clearBudget() {
  await testDb.exec("DELETE FROM judicial_rate_budget");
}

/**
 * The TJPE first-degree PJe, enabled and cleared for query and storage. One row for the whole
 * file: an installation is public configuration and every test brings its own offices. The court
 * code is the real one because the court's time zone is resolved from it.
 */
function mniSource(overrides: Partial<Parameters<typeof upsertInstallation>[0]> = {}) {
  return upsertInstallation({
    kind: "mni",
    courtCode: "TJPE",
    courtName: "Tribunal de Justiça de Pernambuco",
    degree: "first",
    system: "pje",
    purpose: "case_tracking",
    baseUrl: "https://pjemni.exemplo.jus.br/1g/servico-intercomunicacao-2.2.2",
    contractVersion: "MNI 2.2.2",
    authKind: "none",
    discoveryStatus: "spike_approved",
    permissions: { query: "permitido", cache: "permitido" },
    allowedHosts: ["pjemni.exemplo.jus.br"],
    enabled: true,
    rateLimitPerMinute: 600,
    dailyRequestBudget: 500,
    ...overrides,
  });
}

let requests = 0;
/**
 * Answers `consultarProcesso` by the key the connector asks with: the bare number for a full
 * read, `number@dataReferencia` for an incremental one. A lookup made with a `since` nobody
 * registered finds no answer, which is how these tests assert the `since` that was sent.
 */
function stub(installationId: string, answers: Record<string, string>) {
  const map = new Map<string, { contentType?: string; body: string }>();
  for (const [suffix, envelope] of Object.entries(answers)) {
    map.set(
      fixtureKey(installationId, "POST", "", undefined, `consultarProcesso:${CNJ}${suffix}`),
      { contentType: XOP_CONTENT_TYPE, body: multipart(envelope) },
    );
  }
  requests = 0;
  setFixtureTransport(map, () => { requests += 1; });
}

async function confirmedLink(officeId: string, userId: string, caseId: string, installationId: string) {
  const proposed = await runCapability(context(officeId, userId), "k5_judicial_link_case", {
    caseId, installationId, number: CNJ, degree: "first",
  }) as { link: { id: string; cnjNumber: string | null; confirmation: string } };
  assert.equal(proposed.link.cnjNumber, CNJ);
  assert.equal(proposed.link.confirmation, "pending_review");
  await runCapability(context(officeId, userId), "k5_judicial_confirm_link", { linkId: proposed.link.id, decision: "confirmed" });
  return proposed.link.id;
}

type Movements = Awaited<ReturnType<typeof judicial.listJudicialMovements>>;

async function movementsOf(officeId: string, userId: string, input: Record<string, unknown>): Promise<Movements> {
  return await runCapability(context(officeId, userId), "k5_judicial_list_movements", input) as Movements;
}

async function count(sql: string, ...params: unknown[]): Promise<number> {
  return Number(((await testDb.prepare(sql).get(...params)) as { n: number | string }).n);
}

test.after(() => resetTransport());

test("confirming a link on a source that looks proceedings up starts the 'case' subscription; other sources get none", async () => {
  const { officeA, lawyerA, caseA } = await seed();
  await clearQueue();
  const installation = await mniSource();

  const linkId = await confirmedLink(officeA, lawyerA, caseA, installation.id);
  const subscriptions = await listSubscriptions(officeA, { linkId });
  assert.equal(subscriptions.length, 1);
  assert.equal(subscriptions[0].targetKind, "case");
  assert.equal(subscriptions[0].status, "active");
  assert.equal(subscriptions[0].authorizedBy, lawyerA, "autorizada por quem confirmou");
  assert.equal(subscriptions[0].installationId, installation.id);
  assert.ok(subscriptions[0].intervalMinutes >= 360);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_sync_job WHERE office_id = ?", officeA), 0, "confirmar não consulta o tribunal");

  // Confirming again does not create a second subscription.
  await runCapability(context(officeA, lawyerA), "k5_judicial_confirm_link", { linkId, decision: "confirmed" });
  assert.equal((await listSubscriptions(officeA, { linkId })).length, 1);

  // A gazette source is followed by window, not by lookup: confirming there starts nothing here.
  const djen = await upsertInstallation({
    kind: "djen", courtCode: "DJEN-MOV", courtName: "Diário de Justiça Eletrônico Nacional",
    degree: "not_applicable", system: "not_applicable", purpose: "publications",
    baseUrl: "https://comunica.exemplo.jus.br/", authKind: "none", discoveryStatus: "spike_approved",
    permissions: { query: "permitido", cache: "permitido" }, allowedHosts: ["comunica.exemplo.jus.br"], enabled: true,
  });
  const djenLink = await confirmedLink(officeA, lawyerA, caseA, djen.id);
  assert.equal((await listSubscriptions(officeA, { linkId: djenLink })).length, 0);
  const refresh = await runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId: djenLink }) as { job: { operation: string } };
  assert.equal(refresh.job.operation, "listChanges", "a fonte de publicações continua na coleta por janela");

  // Unlinking withdraws the standing authorization with the link.
  assert.equal(await unlinkCase(officeA, linkId), true);
  assert.equal((await listSubscriptions(officeA, { linkId }))[0].status, "cancelled");
});

test("first collection is history: 26 movements in UTC, the cover without personal data, and no alert", async () => {
  const { officeA, lawyerA, caseA } = await seed();
  await clearQueue();
  await clearBudget();
  const installation = await mniSource();
  const linkId = await confirmedLink(officeA, lawyerA, caseA, installation.id);
  stub(installation.id, { "": FULL, [`@${SINCE_AFTER_FIRST}`]: FULL });

  const queued = await runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId }) as {
    job: { id: string; operation: string; kind: string; status: string; windowFrom: string | null }; created: boolean;
  };
  assert.equal(queued.created, true);
  assert.equal(queued.job.operation, "lookupCase");
  assert.equal(queued.job.kind, "manual");
  assert.equal(queued.job.status, "queued", "a consulta nunca roda dentro da requisição");
  assert.equal(queued.job.windowFrom, null);
  // A second click while the first is pending reuses the job.
  const repeated = await runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId }) as typeof queued;
  assert.equal(repeated.created, false);
  assert.equal(repeated.job.id, queued.job.id);

  const first = await processNextJudicialJob();
  assert.equal(first?.jobId, queued.job.id);
  assert.equal(first?.status, "completed");
  assert.equal(first?.inserted, 26);
  assert.equal(first?.duplicates, 0);
  assert.equal(first?.alerts, 0, "a carga histórica não vira novidade");
  assert.equal(requests, 1);

  assert.equal(await count("SELECT count(*) AS n FROM judicial_alert WHERE office_id = ?", officeA), 0);
  assert.equal(await count("SELECT count(*) AS n FROM notification_event WHERE office_id = ?", officeA), 0);

  const rows = (await testDb.prepare(`
    SELECT source_movement_id, event_at, event_precision, event_timezone, tpu_code, source_text, linked_document_ids
    FROM judicial_movement WHERE office_id = ? ORDER BY event_at, source_movement_id
  `).all(officeA)) as Array<{
    source_movement_id: string; event_at: string; event_precision: string; event_timezone: string;
    tpu_code: string | null; source_text: string; linked_document_ids: string | null;
  }>;
  assert.equal(rows.length, 26);
  assert.ok(rows.every((row) => row.event_timezone === "America/Recife" && row.event_precision === "second"));
  const byId = new Map(rows.map((row) => [row.source_movement_id, row]));
  // 09:36:26 and 19:06:33 on the court's clock (UTC-3) are 12:36:26 and 22:06:33 UTC.
  assert.equal(new Date(byId.get("900003")!.event_at).toISOString(), "2026-07-17T12:36:26.000Z");
  assert.equal(new Date(byId.get("900026")!.event_at).toISOString(), "2026-12-04T22:06:33.000Z");
  assert.equal(new Date(byId.get("900001")!.event_at).toISOString(), "2026-07-21T13:29:03.000Z");
  assert.equal(byId.get("900003")!.source_text, "Distribuído por sorteio");
  assert.equal(byId.get("900003")!.tpu_code, "26");
  assert.equal(byId.get("900005")!.linked_document_ids, JSON.stringify(["700027"]));
  assert.equal(byId.get("900003")!.linked_document_ids, null);
  assert.equal(rows.filter((row) => row.linked_document_ids !== null).length, 12);

  const record = (await testDb.prepare(`
    SELECT record_kind, cnj_number, link_id, organ_name, class_code, filed_at, secrecy_level, parties, lawyers,
           court_timezone, collected_at
    FROM judicial_source_record WHERE office_id = ? AND installation_id = ?
  `).get(officeA, installation.id)) as Record<string, string | number | null>;
  assert.equal(record.record_kind, "case");
  assert.equal(record.cnj_number, CNJ);
  assert.equal(record.link_id, linkId);
  assert.equal(record.organ_name, "1ª Vara Cível da Comarca Fictícia");
  assert.equal(record.class_code, "7");
  assert.equal(new Date(String(record.filed_at)).toISOString(), "2026-07-17T12:36:25.000Z");
  assert.equal(Number(record.secrecy_level), 0);
  assert.equal(record.court_timezone, "America/Recife");
  assert.notEqual(record.collected_at, null);
  assert.deepEqual(JSON.parse(String(record.parties)), [
    { name: "Pessoa Fictícia 1", pole: "active" }, { name: "Pessoa Fictícia 3", pole: "passive" },
  ]);
  assert.deepEqual(JSON.parse(String(record.lawyers)), [
    { name: "Pessoa Fictícia 2", oab: "PE00000A" }, { name: "Pessoa Fictícia 4", oab: null },
  ]);

  // The stored original is the minimised envelope: nothing of the parties' personal data is kept.
  const snapshots = (await testDb.prepare(
    "SELECT payload, parser_version, operation, record_id, job_id FROM judicial_snapshot WHERE office_id = ?",
  ).all(officeA)) as Array<{ payload: string; parser_version: string; operation: string; record_id: string | null; job_id: string | null }>;
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].payload, minimizeConsultarProcessoEnvelope(FULL));
  assert.equal(snapshots[0].parser_version, MNI_PARSER_VERSION);
  assert.equal(snapshots[0].operation, "lookupCase");
  assert.equal(snapshots[0].job_id, queued.job.id);
  assert.notEqual(snapshots[0].record_id, null);
  for (const value of PERSONAL) {
    assert.ok(FULL.includes(value), `a fixture deveria conter ${value}`);
    assert.ok(!snapshots[0].payload.includes(value), `dado pessoal no snapshot: ${value}`);
  }
  const everything = JSON.stringify([
    await testDb.prepare("SELECT * FROM judicial_source_record WHERE office_id = ?").all(officeA),
    await testDb.prepare("SELECT * FROM judicial_movement WHERE office_id = ?").all(officeA),
  ]);
  for (const value of PERSONAL.filter((item) => item !== "endereco" && item !== "prioridade")) {
    assert.ok(!everything.includes(value), `dado pessoal nas linhas normalizadas: ${value}`);
  }

  // Running it again is what a retry does, and what "Atualizar" twice in a day does. It is inert,
  // and it already asks only from two days before the newest stored movement.
  await clearBudget();
  const again = await runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId }) as typeof queued;
  assert.equal(again.job.status, "queued");
  const replay = await processNextJudicialJob();
  assert.equal(replay?.status, "completed");
  assert.equal(replay?.inserted, 0, "nenhum andamento duplicado");
  assert.equal(replay?.duplicates, 26);
  assert.equal(replay?.alerts, 0, "e nenhum alerta");
  assert.equal(await count("SELECT count(*) AS n FROM judicial_movement WHERE office_id = ?", officeA), 26);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_snapshot WHERE office_id = ?", officeA), 1, "o mesmo original não é gravado duas vezes");
  assert.equal(await count("SELECT count(*) AS n FROM judicial_alert WHERE office_id = ?", officeA), 0);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_source_record WHERE office_id = ?", officeA), 1);
});

test("a later collection sends `since`, stores only the new movement and announces it once", async () => {
  const { officeA, lawyerA, caseA } = await seed();
  await clearQueue();
  await clearBudget();
  const installation = await mniSource();
  const linkId = await confirmedLink(officeA, lawyerA, caseA, installation.id);
  const [subscription] = await listSubscriptions(officeA, { linkId });

  // First tick of the subscription: the whole history, asked with no dataReferencia.
  stub(installation.id, { "": FULL });
  const scheduled = await scheduleDueSubscriptions();
  assert.equal(scheduled.queued, 1);
  const job = (await testDb.prepare(
    "SELECT id, kind, operation, request, link_id, window_from FROM judicial_sync_job WHERE office_id = ? AND subscription_id = ?",
  ).get(officeA, subscription.id)) as { id: string; kind: string; operation: string; request: string; link_id: string; window_from: string | null };
  assert.equal(job.kind, "refresh");
  assert.equal(job.operation, "lookupCase");
  assert.equal(job.link_id, linkId);
  assert.equal(job.request, "{}", "o número não viaja no pedido; o coletor o lê do vínculo");
  // The next tick is deferred: asking again right away queues nothing.
  assert.equal((await scheduleDueSubscriptions()).queued, 0);

  const history = await processNextJudicialJob();
  assert.equal(history?.jobId, job.id);
  assert.equal(history?.status, "completed");
  assert.equal(history?.inserted, 26);
  assert.equal(history?.alerts, 0);
  const afterFirst = (await listSubscriptions(officeA, { linkId }))[0];
  assert.equal(afterFirst.watermark, "2026-12-04T22:06:33Z", "a marca d'água é o andamento mais novo visto");
  assert.notEqual(afterFirst.lastSuccessAt, null);
  assert.ok(afterFirst.nextRunAt > Date.now());

  // Next tick. Only the key with the expected dataReferencia has an answer, so completing at all
  // proves the lookup was made with `since` = newest stored movement minus two days.
  await clearBudget();
  stub(installation.id, { [`@${SINCE_AFTER_FIRST}`]: WITH_EXTRA });
  await testDb.prepare("UPDATE judicial_subscription SET next_run_at = 0 WHERE id = ?").run(subscription.id);
  // Hours have passed since the first collection; a lookup right after one is dispensed (see below).
  await testDb.prepare("UPDATE judicial_source_record SET collected_at = collected_at - interval '7 hours' WHERE office_id = ?").run(officeA);
  assert.equal((await scheduleDueSubscriptions(Date.now() + 7 * 3_600_000)).queued, 1);
  const news = await processNextJudicialJob();
  assert.equal(news?.status, "completed", news?.detail ?? "");
  assert.equal(requests, 1);
  assert.equal(news?.inserted, 1);
  assert.equal(news?.duplicates, 26, "a sobreposição cai na deduplicação");
  assert.equal(news?.alerts, 1);

  // A recurring lookup that comes due minutes after a collection ends without asking the court.
  await testDb.prepare("UPDATE judicial_subscription SET next_run_at = 0 WHERE id = ?").run(subscription.id);
  assert.equal((await scheduleDueSubscriptions(Date.now() + 14 * 3_600_000)).queued, 1);
  const dispensed = await processNextJudicialJob();
  assert.equal(dispensed?.status, "skipped", dispensed?.detail ?? "");
  assert.equal(requests, 1, "nenhuma requisição nova ao tribunal");

  const alerts = await runCapability(context(officeA, lawyerA), "k5_judicial_list_alerts", { caseId: caseA }) as {
    alerts: Array<{ eventKind: string; subjectKind: string; subjectId: string; summary: string; caseId: string | null }>;
  };
  assert.equal(alerts.alerts.length, 1);
  assert.equal(alerts.alerts[0].eventKind, "new_movement");
  assert.equal(alerts.alerts[0].subjectKind, "movement");
  assert.equal(alerts.alerts[0].caseId, caseA);
  assert.match(alerts.alerts[0].summary, /^Movimentação nova em Tribunal de Justiça de Pernambuco: Expedição de novo documento\.$/);

  // Whoever confirmed the link follows the case, and gets one notification for the collection.
  const events = (await testDb.prepare(
    "SELECT event_type, source_kind, intended_recipients_json, historical FROM notification_event WHERE office_id = ?",
  ).all(officeA)) as Array<{ event_type: string; source_kind: string; intended_recipients_json: string; historical: number }>;
  assert.equal(events.length, 1);
  assert.equal(events[0].event_type, "judicial.movement.new");
  assert.equal(events[0].source_kind, "judicial_alert");
  assert.deepEqual(JSON.parse(events[0].intended_recipients_json), [lawyerA]);
  assert.equal(Number(events[0].historical), 0);

  // The same answer again adds nothing and announces nothing.
  await clearBudget();
  stub(installation.id, { [`@${SINCE_AFTER_EXTRA}`]: WITH_EXTRA });
  await runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId });
  const replay = await processNextJudicialJob();
  assert.equal(replay?.status, "completed", replay?.detail ?? "");
  assert.equal(replay?.inserted, 0);
  assert.equal(replay?.alerts, 0);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_alert WHERE office_id = ?", officeA), 1);
  assert.equal(await count("SELECT count(*) AS n FROM notification_event WHERE office_id = ?", officeA), 1);

  // Reading: newest first, the court's clock with its offset, and the cover of the link.
  const page = await movementsOf(officeA, lawyerA, { linkId, limit: 10 });
  assert.equal(page.untrustedContent, true);
  assert.equal(page.movements.length, 10);
  assert.equal(page.movements[0].text, EXTRA_TEXT);
  assert.equal(page.movements[0].eventAt, "2026-12-10T10:15:00-03:00");
  assert.equal(page.movements[0].eventPrecision, "second");
  assert.equal(page.movements[0].eventTimezone, "America/Recife");
  assert.equal(page.movements[0].tpuCode, "60");
  assert.equal(page.movements[0].sourceCode, "60");
  assert.equal(page.movements[0].hasLinkedDocuments, false);
  assert.equal(page.movements[0].linkId, linkId);
  assert.equal(page.movements[1].eventAt, "2026-12-04T19:06:33-03:00");
  assert.equal(page.movements[1].hasLinkedDocuments, true);
  assert.equal(typeof page.nextCursor, "string");
  assert.equal(page.nextCursor, page.movements[9].id);

  const rest = await movementsOf(officeA, lawyerA, { linkId, limit: 100, cursor: page.nextCursor });
  assert.equal(rest.movements.length, 17);
  assert.equal(rest.nextCursor, null);
  assert.equal(rest.movements.some((movement) => page.movements.some((earlier) => earlier.id === movement.id)), false);
  const instants = [...page.movements, ...rest.movements].map((movement) => Date.parse(movement.eventAt));
  assert.deepEqual(instants, [...instants].sort((a, b) => b - a), "do mais recente para o mais antigo");
  assert.equal(rest.movements.at(-1)?.eventAt, "2026-07-17T09:36:26-03:00");

  assert.equal(page.links.length, 1);
  const cover = page.links[0];
  assert.equal(cover.linkId, linkId);
  assert.equal(cover.caseId, caseA);
  assert.equal(cover.cnjNumber, CNJ);
  assert.equal(cover.courtCode, "TJPE");
  assert.equal(cover.organName, "1ª Vara Cível da Comarca Fictícia");
  assert.equal(cover.classCode, "7");
  assert.equal(cover.filedAt, "2026-07-17T09:36:25-03:00");
  assert.equal(cover.secrecyLevel, 0);
  assert.equal(cover.claimValue, 1000);
  assert.deepEqual(cover.subjectCodes, ["12506"]);
  assert.deepEqual(cover.parties, [{ name: "Pessoa Fictícia 1", pole: "active" }, { name: "Pessoa Fictícia 3", pole: "passive" }]);
  assert.deepEqual(cover.lawyers, [{ name: "Pessoa Fictícia 2", oab: "PE00000A" }, { name: "Pessoa Fictícia 4", oab: null }]);
  assert.notEqual(cover.lastCollectedAt, null);
  assert.equal(cover.lastJob?.status, "completed");
  assert.equal(cover.lastJob?.operation, "lookupCase");
  assert.equal(cover.lastJob?.errorCode, null);

  // By case: the same movements, through every active link of the case.
  const byCase = await movementsOf(officeA, lawyerA, { caseId: caseA });
  assert.equal(byCase.movements.length, 27);
  assert.equal(byCase.links.length, 1);
  // Neither filter is an error of the caller's office; it is just not a question.
  await assert.rejects(
    () => movementsOf(officeA, lawyerA, {}),
    (error: unknown) => error instanceof CapabilityError && error.code === "INVALID",
  );
});

test("sealed or missing proceeding: terminal, no retry, no incident, subscription suspended, and 'Atualizar' may try again", async () => {
  const { officeA, lawyerA, caseA } = await seed();
  await clearQueue();
  await clearBudget();
  const installation = await mniSource();
  const linkId = await confirmedLink(officeA, lawyerA, caseA, installation.id);
  stub(installation.id, { "": NOT_FOUND });

  assert.equal((await scheduleDueSubscriptions()).queued, 1);
  const outcome = await processNextJudicialJob();
  assert.equal(outcome?.status, "failed");
  assert.equal(outcome?.inserted, 0);
  assert.equal(requests, 1);

  const job = (await findJob(officeA, outcome!.jobId))!;
  assert.equal(job.status, "failed");
  assert.equal(job.errorCode, "not_found_in_source");
  assert.equal(job.errorMessage, CASE_NOT_AVAILABLE_MESSAGE);
  assert.equal(job.attempts, 1);
  // Nothing is left to claim: the job is not retried.
  assert.equal(await processNextJudicialJob(), undefined);
  assert.equal(requests, 1);

  const [suspended] = await listSubscriptions(officeA, { linkId });
  assert.equal(suspended.status, "suspended");
  assert.equal(suspended.suspendedReason, CASE_NOT_AVAILABLE_MESSAGE);
  // And the scheduler leaves a suspended subscription alone.
  assert.equal((await scheduleDueSubscriptions(Date.now() + 24 * 3_600_000)).queued, 0);

  // An expected answer is not a failure in the inbox, and nobody is notified of an incident.
  assert.equal(await count("SELECT count(*) AS n FROM judicial_alert WHERE office_id = ?", officeA), 0);
  assert.equal(await count("SELECT count(*) AS n FROM notification_event WHERE office_id = ?", officeA), 0);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_movement WHERE office_id = ?", officeA), 0);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_source_record WHERE office_id = ?", officeA), 0);

  // The panel reads the exact message from the link's last job.
  const listed = await movementsOf(officeA, lawyerA, { linkId });
  assert.equal(listed.movements.length, 0);
  assert.equal(listed.links[0].lastCollectedAt, null);
  assert.equal(listed.links[0].lastJob?.status, "failed");
  assert.equal(listed.links[0].lastJob?.errorCode, "not_found_in_source");
  assert.equal(listed.links[0].lastJob?.errorMessage, CASE_NOT_AVAILABLE_MESSAGE);
  const links = await runCapability(context(officeA, lawyerA), "k5_judicial_list_links", { caseId: caseA }) as {
    jobs: Array<{ linkId: string | null; errorMessage: string | null }>;
  };
  assert.equal(links.jobs.find((item) => item.linkId === linkId)?.errorMessage, CASE_NOT_AVAILABLE_MESSAGE);

  // A person may ask again. The same answer ends the same way, with the subscription still stopped.
  await clearBudget();
  const retry = await runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId }) as { job: { id: string; status: string; operation: string } };
  assert.equal(retry.job.status, "queued");
  assert.equal(retry.job.operation, "lookupCase");
  assert.equal((await processNextJudicialJob())?.status, "failed");
  assert.equal((await listSubscriptions(officeA, { linkId }))[0].status, "suspended");

  // The seal is lifted: the next manual attempt collects, and the recurring lookup comes back.
  await clearBudget();
  stub(installation.id, { "": FULL });
  const lifted = await runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId }) as typeof retry;
  assert.equal(lifted.job.id, retry.job.id, "a mesma chave do dia reabre a tarefa encerrada");
  assert.equal(lifted.job.status, "queued");
  const collected = await processNextJudicialJob();
  assert.equal(collected?.status, "completed", collected?.detail ?? "");
  assert.equal(collected?.inserted, 26);
  assert.equal(collected?.alerts, 0, "a primeira coleta concluída continua sendo histórico");
  const [resumed] = await listSubscriptions(officeA, { linkId });
  assert.equal(resumed.status, "active");
  assert.equal(resumed.suspendedReason, null);
  assert.equal((await findJob(officeA, lifted.job.id))?.errorCode, null);
});

test("isolation: another office's link is NOT_FOUND, and two offices on the same proceeding share nothing", async () => {
  const { officeA, officeB, lawyerA, lawyerB, caseA, caseB } = await seed();
  await clearQueue();
  await clearBudget();
  const installation = await mniSource();
  const linkA = await confirmedLink(officeA, lawyerA, caseA, installation.id);
  const linkB = await confirmedLink(officeB, lawyerB, caseB, installation.id);
  stub(installation.id, { "": FULL });

  await runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId: linkA });
  await runCapability(context(officeB, lawyerB), "k5_judicial_request_refresh", { linkId: linkB });
  assert.equal((await processNextJudicialJob())?.inserted, 26);
  assert.equal((await processNextJudicialJob())?.inserted, 26, "o segundo escritório tem a sua própria cópia");

  // The office comes from the trusted context: a forged link id is a not-found, never data.
  await assert.rejects(
    () => movementsOf(officeA, lawyerA, { linkId: linkB }),
    (error: unknown) => error instanceof CapabilityError && error.code === "NOT_FOUND",
  );
  await assert.rejects(
    () => movementsOf(officeB, lawyerB, { linkId: linkA }),
    (error: unknown) => error instanceof CapabilityError && error.code === "NOT_FOUND",
  );
  // Naming the other office's case finds no link, so there is nothing to read.
  const foreignCase = await movementsOf(officeA, lawyerA, { caseId: caseB });
  assert.deepEqual(foreignCase.movements, []);
  assert.deepEqual(foreignCase.links, []);
  // A link of this office under a case it does not belong to is not found either.
  await assert.rejects(
    () => movementsOf(officeA, lawyerA, { linkId: linkA, caseId: caseB }),
    (error: unknown) => error instanceof CapabilityError && error.code === "NOT_FOUND",
  );

  const forA = await movementsOf(officeA, lawyerA, { linkId: linkA, limit: 100 });
  const forB = await movementsOf(officeB, lawyerB, { linkId: linkB, limit: 100 });
  assert.equal(forA.movements.length, 26);
  assert.equal(forB.movements.length, 26);
  const idsA = new Set(forA.movements.map((movement) => movement.id));
  assert.equal(forB.movements.some((movement) => idsA.has(movement.id)), false);
  assert.ok(forA.movements.every((movement) => movement.linkId === linkA));
  // A cursor taken from the other office's page selects nothing: it resolves inside the caller's office only.
  const crossed = await movementsOf(officeA, lawyerA, { linkId: linkA, cursor: forB.movements[5].id });
  assert.deepEqual(crossed.movements, []);

  const records = (await testDb.prepare(
    "SELECT office_id FROM judicial_source_record WHERE installation_id = ? AND office_id IN (?, ?)",
  ).all(installation.id, officeA, officeB)) as Array<{ office_id: string }>;
  assert.deepEqual(records.map((row) => row.office_id).sort(), [officeA, officeB].sort());
  assert.equal(await count("SELECT count(*) AS n FROM judicial_snapshot WHERE office_id = ?", officeA), 1);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_snapshot WHERE office_id = ?", officeB), 1);

  // An agent only receives what a source cleared for AI, and this one did not.
  const agent = await judicial.listJudicialMovements({ ...context(officeA, lawyerA), invocation: "agent" }, { linkId: linkA });
  assert.deepEqual(agent.movements, []);
  assert.deepEqual(agent.links, []);
  assert.equal(agent.untrustedContent, true);
});

test("a source whose terms are not cleared is never asked, by any path", async () => {
  const { officeA, lawyerA, caseA } = await seed();
  await clearQueue();
  await clearBudget();
  // The second-degree installation, as its source card ships: every permission unclear.
  const installation = await mniSource({
    degree: "second",
    baseUrl: "https://pjemni.exemplo.jus.br/2g/servico-intercomunicacao-2.2.2",
    permissions: {},
  });
  assert.equal(installation.permissions.query, "nao_esclarecido");
  const linkId = await confirmedLink(officeA, lawyerA, caseA, installation.id);
  stub(installation.id, { "": FULL });

  // The person's authorization is recorded all the same; it is the source that is not ready.
  const [subscription] = await listSubscriptions(officeA, { linkId });
  assert.equal(subscription.targetKind, "case");

  await assert.rejects(
    () => runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId }),
    (error: unknown) => error instanceof CapabilityError && error.code === "NOT_READY",
  );

  const scheduled = await scheduleDueSubscriptions();
  assert.equal(scheduled.queued, 0);
  assert.deepEqual(scheduled.skipped, [{ subscriptionId: subscription.id, reason: "permissions_not_cleared" }]);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_sync_job WHERE office_id = ?", officeA), 0);
  assert.equal((await listSubscriptions(officeA, { linkId }))[0].status, "active", "aguarda a fonte, sem ser suspensa");

  // Even a job that reached the queue some other way stops at the collector's gate.
  const { job } = await enqueueJob({ officeId: officeA, installationId: installation.id, linkId, kind: "manual", operation: "lookupCase" });
  const outcome = await processNextJudicialJob();
  assert.equal(outcome?.jobId, job.id);
  assert.equal(outcome?.status, "failed");
  assert.equal((await findJob(officeA, job.id))?.errorCode, "human_action_required");
  assert.equal(requests, 0, "nenhuma requisição saiu");
  assert.equal(await count("SELECT count(*) AS n FROM judicial_movement WHERE office_id = ?", officeA), 0);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_source_record WHERE office_id = ?", officeA), 0);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_snapshot WHERE office_id = ?", officeA), 0);
});

test("the number comes from the confirmed link, never from the job's request", async () => {
  const { officeA, lawyerA, caseA } = await seed();
  await clearQueue();
  await clearBudget();
  const installation = await mniSource();
  stub(installation.id, { "": FULL });

  // A link still awaiting review authorizes nothing.
  const { link: pending } = await createCaseLink({
    officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id,
    cnjNumber: CNJ, nativeNumber: null, degree: "first", confirmed: false,
  });
  const unconfirmed = await enqueueJob({
    officeId: officeA, installationId: installation.id, linkId: pending.id, kind: "manual", operation: "lookupCase",
    request: { cnjNumbers: [CNJ], cnjNumber: CNJ },
  });
  assert.equal((await processNextJudicialJob())?.status, "failed");
  assert.equal((await findJob(officeA, unconfirmed.job.id))?.errorCode, "human_action_required");

  // Nor does a job with no link at all, whatever its request says.
  const loose = await enqueueJob({
    officeId: officeA, installationId: installation.id, linkId: null, kind: "manual", operation: "lookupCase",
    request: { cnjNumbers: [CNJ], cnjNumber: CNJ },
  });
  assert.equal((await processNextJudicialJob())?.status, "failed");
  assert.equal((await findJob(officeA, loose.job.id))?.errorCode, "unsupported");

  assert.equal(requests, 0);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_movement WHERE office_id = ?", officeA), 0);
});

test("a court with no mapped time zone is refused instead of stored with a guessed hour", async () => {
  const { officeA, lawyerA, caseA } = await seed();
  await clearQueue();
  await clearBudget();
  const installation = await mniSource({ courtCode: "TJXX", courtName: "Tribunal Sem Fuso" });
  const linkId = await confirmedLink(officeA, lawyerA, caseA, installation.id);
  stub(installation.id, { "": FULL });

  await runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId });
  const outcome = await processNextJudicialJob();
  assert.equal(outcome?.status, "failed");
  const job = (await findJob(officeA, outcome!.jobId))!;
  assert.equal(job.errorCode, "unsupported");
  assert.match(job.errorMessage ?? "", /fuso horário de Tribunal Sem Fuso não está mapeado/);
  assert.equal(job.attempts, 1);
  assert.equal(await processNextJudicialJob(), undefined, "não é uma falha que outra tentativa resolva");

  assert.equal(await count("SELECT count(*) AS n FROM judicial_movement WHERE office_id = ?", officeA), 0);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_source_record WHERE office_id = ?", officeA), 0);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_snapshot WHERE office_id = ?", officeA), 0, "nada do lote foi gravado");
});

test("a reply the parser cannot read is quarantined with a minimised snapshot labelled with the MNI parser", async () => {
  const { officeA, lawyerA, caseA } = await seed();
  await clearQueue();
  await clearBudget();
  const installation = await mniSource();
  const linkId = await confirmedLink(officeA, lawyerA, caseA, installation.id);
  // The court answers about a different proceeding: the cover is complete, and it is not ours.
  const foreign = FULL.replace(`numero="${CNJ}"`, 'numero="00000022520268172001"');
  assert.notEqual(foreign, FULL);
  stub(installation.id, { "": foreign });

  const { job } = await runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId }) as { job: { id: string } };
  const outcome = await processNextJudicialJob();
  assert.equal(outcome?.status, "quarantined");
  assert.equal((await findJob(officeA, job.id))?.errorCode, "schema_changed");

  const snapshot = (await testDb.prepare(
    "SELECT payload, parser_version, operation FROM judicial_snapshot WHERE office_id = ? AND job_id = ?",
  ).get(officeA, job.id)) as { payload: string; parser_version: string; operation: string } | undefined;
  assert.notEqual(snapshot, undefined, "o original fica para diagnóstico");
  assert.equal(snapshot?.parser_version, MNI_PARSER_VERSION);
  assert.equal(snapshot?.operation, "lookupCase");
  assert.equal(snapshot?.payload, minimizeConsultarProcessoEnvelope(foreign));
  for (const value of PERSONAL) assert.ok(!snapshot!.payload.includes(value), `dado pessoal no snapshot de falha: ${value}`);
  assert.equal(await count("SELECT count(*) AS n FROM judicial_movement WHERE office_id = ?", officeA), 0);
});
