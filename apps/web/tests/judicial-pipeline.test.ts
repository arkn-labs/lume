import { testDb } from "./test-setup";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

import type { WorkspaceContext } from "../src/lib/application/context";
import { CapabilityError } from "../src/lib/capabilities/errors";
import { ConnectorError } from "../src/lib/judicial/contracts";
import { runCapability } from "../src/lib/agent-tools";
import * as judicial from "../src/lib/application/judicial-service";
import { upsertInstallation } from "../src/lib/judicial/repositories/installations";
import { createCaseLink, confirmCaseLink, listCaseLinks, unlinkCase } from "../src/lib/judicial/repositories/links";
import { createSubscription, listDueSubscriptions, subscriptionStillAuthorized, findSubscriptionById } from "../src/lib/judicial/repositories/subscriptions";
import { claimJob, completeJob, enqueueJob, findJob, requestsUsedToday } from "../src/lib/judicial/jobs/queue";
import { ingestPublications } from "../src/lib/judicial/repositories/evidence";
import { scheduleDueSubscriptions, scheduleBackfill } from "../src/lib/judicial/jobs/scheduler";
import { processNextJudicialJob } from "../src/lib/judicial/jobs/collector";
import { fixtureKey } from "../src/lib/judicial/connectors/transport";
import { setFixtureTransport, resetTransport } from "../src/lib/judicial/connectors";
import { openModules } from "./support/open-module";

const VALID = "00000010520258260100";
const VALID_OTHER = "12345677920248130001";
const TODAY = new Date().toISOString().slice(0, 10);

function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/judicial/${name}`, import.meta.url), "utf8");
}

type Seed = {
  officeA: string; officeB: string;
  lawyerA: string; reviewerA: string; lawyerB: string;
  caseA: string; caseB: string;
};

async function seed(): Promise<Seed> {
  const officeA = randomUUID();
  const officeB = randomUUID();
  const lawyerA = randomUUID();
  const reviewerA = randomUUID();
  const lawyerB = randomUUID();

  (await testDb.prepare("INSERT INTO user (id, email, name) VALUES (?, ?, ?), (?, ?, ?), (?, ?, ?)").run(
    lawyerA, `a-${randomUUID()}@alfa.test`, "Advogada Alfa",
    reviewerA, `r-${randomUUID()}@alfa.test`, "Revisor Alfa",
    lawyerB, `b-${randomUUID()}@beta.test`, "Advogado Beta",
  ));
  (await testDb.prepare("INSERT INTO office (id, name) VALUES (?, ?), (?, ?)").run(officeA, "Alfa Advocacia", officeB, "Beta Advocacia"));
  (await testDb.prepare("INSERT INTO office_member (id, office_id, user_id) VALUES (?, ?, ?), (?, ?, ?)").run(
    randomUUID(), officeA, lawyerA,
    randomUUID(), officeB, lawyerB,
  ));
  await openModules(officeA, ["publications"]);
  await openModules(officeB, ["publications"]);

  const caseA = randomUUID();
  const caseB = randomUUID();
  (await testDb.prepare("INSERT INTO vault_case (id, office_id, name, created_by) VALUES (?, ?, ?, ?), (?, ?, ?, ?)").run(
    caseA, officeA, `Caso Alfa ${caseA.slice(0, 6)}`, lawyerA,
    caseB, officeB, `Caso Beta ${caseB.slice(0, 6)}`, lawyerB,
  ));

  return { officeA, officeB, lawyerA, reviewerA, lawyerB, caseA, caseB };
}

function context(officeId: string, userId: string): WorkspaceContext {
  return { officeId, userId };
}

/**
 * The queue is deliberately global — a worker claims the next job for any office — so a test that
 * drives the collector starts from an empty queue instead of claiming whatever an earlier test
 * left pending and asserting against the wrong run.
 */
async function clearQueue() {
  (await testDb.exec("UPDATE judicial_sync_job SET status = 'cancelled', lease_owner = NULL, lease_until = 0 WHERE status IN ('queued','running')"));
  (await testDb.exec("UPDATE judicial_subscription SET status = 'cancelled' WHERE status = 'active'"));
}

/**
 * Two collections in the same millisecond are exactly what the minimum spacing exists to stop, so
 * a test about ingestion has to clear the ledger between runs to reach the code it is testing.
 * The spacing itself is asserted separately, in the budget tests.
 */
async function clearBudget() {
  (await testDb.exec("DELETE FROM judicial_rate_budget"));
}

let installationCounter = 0;
/** A fresh installation per test, so enabling one source never leaks into another assertion. */
function source(overrides: Partial<Parameters<typeof upsertInstallation>[0]> = {}) {
  installationCounter += 1;
  return upsertInstallation({
    kind: "djen",
    courtCode: `DJEN${installationCounter}`,
    courtName: "Diário de Justiça Eletrônico Nacional",
    degree: "not_applicable",
    system: "not_applicable",
    purpose: "publications",
    baseUrl: "https://comunica.exemplo.jus.br/",
    authKind: "none",
    discoveryStatus: "spike_approved",
    permissions: { query: "permitido", cache: "permitido" },
    allowedHosts: ["comunica.exemplo.jus.br"],
    enabled: true,
    rateLimitPerMinute: 600,
    dailyRequestBudget: 500,
    ...overrides,
  });
}

/** Registers the sample a job will resolve to, keyed exactly as the transport looks it up. */
function stub(entries: Array<{ installationId: string; numero: string; from?: string; to?: string; body: string; page?: number }>) {
  const map = new Map<string, { contentType?: string; body: string; status?: number }>();
  for (const entry of entries) {
    map.set(fixtureKey(entry.installationId, "GET", "api/v1/comunicacao", {
      dataDisponibilizacaoInicio: entry.from ?? TODAY,
      dataDisponibilizacaoFim: entry.to ?? TODAY,
      numeroProcesso: entry.numero,
      itensPorPagina: 100,
      pagina: entry.page ?? 1,
    }), { body: entry.body });
  }
  setFixtureTransport(map);
}

test.after(() => resetTransport());

test("linking: a proposed link never starts confirmed, whoever proposed it", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  const installation = await source();
  const result = await runCapability(context(officeA, lawyerA), "k5_judicial_link_case", {
    caseId: caseA, installationId: installation.id, number: "0000001-05.2025.8.26.0100", degree: "first",
  }) as Awaited<ReturnType<typeof judicial.linkJudicialCase>>;

  assert.equal(result.created, true);
  assert.equal(result.numberKind, "cnj");
  assert.equal(result.link.cnjNumber, VALID);
  assert.equal(result.link.confirmation, "pending_review", "a confirmação é um ato humano separado");

  // Re-linking the same proceeding is not an error and must not duplicate the row.
  const again = await runCapability(context(officeA, lawyerA), "k5_judicial_link_case", {
    caseId: caseA, installationId: installation.id, number: VALID, degree: "first",
  }) as typeof result;
  assert.equal(again.created, false);
  assert.equal(again.link.id, result.link.id);
});

test("linking: an unverifiable number is kept as native identity, not rejected", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  const installation = await source();
  const result = await runCapability(context(officeA, lawyerA), "k5_judicial_link_case", {
    caseId: caseA, installationId: installation.id, number: "583.00.2011.123456-7", degree: "first",
  }) as Awaited<ReturnType<typeof judicial.linkJudicialCase>>;

  assert.equal(result.numberKind, "native");
  assert.equal(result.link.cnjNumber, null);
  assert.equal(result.link.nativeNumber, "583.00.2011.123456-7");
});

test("isolation: a case from another office is not linkable and its links are invisible", async () => {
  const { officeA, lawyerA, caseB, officeB, lawyerB } = (await seed());
  const installation = await source();

  // The office comes from the trusted context, so naming another office's case finds nothing.
  await assert.rejects(
    async () => runCapability(context(officeA, lawyerA), "k5_judicial_link_case", {
      caseId: caseB, installationId: installation.id, number: VALID, degree: "first",
    }),
    (error: unknown) => error instanceof CapabilityError && error.code === "NOT_FOUND",
  );

  const { link } = await createCaseLink({
    officeId: officeB, userId: lawyerB, caseId: caseB, installationId: installation.id,
    cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true,
  });

  const seenByA = await runCapability(context(officeA, lawyerA), "k5_judicial_list_links", {}) as { links: Array<{ id: string }> };
  assert.equal(seenByA.links.some((item) => item.id === link.id), false, "vínculo de outro escritório não aparece");

  // And a forged link id from another office is a not-found, not a leak.
  await assert.rejects(
    () => runCapability(context(officeA, lawyerA), "k5_judicial_list_publications", { linkId: link.id }),
    (error: unknown) => error instanceof CapabilityError && error.code === "NOT_FOUND",
  );
});

test("links: unfiltered listings are bounded and the cursor advances without overlap", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  const installation = await source();
  for (let index = 0; index < 25; index += 1) {
    await createCaseLink({
      officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id,
      cnjNumber: null, nativeNumber: `processo-${index}`, degree: "first", confirmed: true,
    });
  }

  const defaultPage = await runCapability(context(officeA, lawyerA), "k5_judicial_list_links", {}) as {
    links: Array<{ id: string }>;
    nextCursor: string | null;
  };
  assert.equal(defaultPage.links.length, 20);
  assert.equal(typeof defaultPage.nextCursor, "string");

  const capabilitySecondPage = await runCapability(context(officeA, lawyerA), "k5_judicial_list_links", {
    cursor: defaultPage.nextCursor,
  }) as typeof defaultPage;
  assert.equal(capabilitySecondPage.links.length, 5);
  assert.equal(capabilitySecondPage.nextCursor, null);
  assert.equal(capabilitySecondPage.links.some((link) => defaultPage.links.some((first) => first.id === link.id)), false);

  const firstPage = await listCaseLinks(officeA, { limit: 10 });
  const secondPage = await listCaseLinks(officeA, { limit: 10, cursor: firstPage.at(-1)?.id });
  assert.equal(firstPage.length, 10);
  assert.equal(secondPage.length, 10);
  assert.equal(secondPage.some((link) => firstPage.some((first) => first.id === link.id)), false);
});

test("inbox filters run before limits and collection state survives a reload", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  (await clearQueue());
  const otherCase = randomUUID();
  (await testDb.prepare("INSERT INTO vault_case (id, office_id, name, created_by) VALUES (?, ?, ?, ?)")
    .run(otherCase, officeA, "Outro caso", lawyerA));
  const installationA = await source();
  const installationB = await source();
  const linkA = (await createCaseLink({
    officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installationA.id,
    cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true,
  })).link;
  const linkB = (await createCaseLink({
    officeId: officeA, userId: lawyerA, caseId: otherCase, installationId: installationB.id,
    cnjNumber: VALID_OTHER, nativeNumber: null, degree: "first", confirmed: true,
  })).link;

  const ingest = async (installation: Awaited<ReturnType<typeof source>>, linkId: string, sourceId: string, cnjNumber: string, date: string) =>
    await ingestPublications({
      officeId: officeA,
      installation,
      linkId,
      jobId: null,
      historical: false,
      result: {
        cursor: null,
        coverage: { truncated: false, pagesFetched: 1, totalReported: 1, windowFrom: date, windowTo: date, rejected: 0 },
        source: { installationId: installation.id, operation: "listChanges", parserVersion: "test", collectedAt: `${date}T12:00:00.000Z` },
        rawPayloads: [{ contentType: "application/json", body: JSON.stringify({ sourceId }) }],
        items: [{
          sourcePublicationId: sourceId, cnjNumber, edition: "1", page: null, officialHash: null,
          body: sourceId, madeAvailableOn: date, publishedOn: date, sourceUpdatedAt: null,
          revisionKind: "original", rawPayloadIndex: 0,
        }],
      },
    });

  await ingest(installationA, linkA.id, `older-${randomUUID()}`, VALID, "2025-01-01");
  await ingest(installationB, linkB.id, `newer-${randomUUID()}`, VALID_OTHER, "2026-01-01");

  const alerts = await judicial.listJudicialAlerts(context(officeA, lawyerA), {
    caseId: caseA, installationId: installationA.id, unreadOnly: false, limit: 1,
  });
  assert.equal(alerts.alerts.length, 1);
  assert.equal(alerts.alerts[0]?.caseId, caseA);
  assert.equal(alerts.alerts[0]?.installationId, installationA.id);

  const publications = await judicial.listJudicialPublications(context(officeA, lawyerA), {
    caseId: caseA, installationId: installationA.id, limit: 1,
  });
  assert.equal(publications.publications.length, 1);
  assert.equal(publications.publications[0]?.installationId, installationA.id);

  const queued = await enqueueJob({
    officeId: officeA, installationId: installationA.id, linkId: linkA.id,
    kind: "manual", operation: "listChanges", request: { cnjNumbers: [VALID] },
    windowFrom: TODAY, windowTo: TODAY,
  });
  const claimed = await claimJob();
  assert.equal(claimed?.job.id, queued.job.id);
  assert.equal(await completeJob(queued.job.id, claimed!.leaseOwner), true);

  const jobs = await judicial.listJudicialJobs(context(officeA, lawyerA), {
    caseId: caseA, installationId: installationA.id, status: "completed", limit: 1,
  });
  assert.equal(jobs.jobs[0]?.id, queued.job.id);
  assert.equal(jobs.jobs[0]?.linkId, linkA.id);

  const links = await judicial.listJudicialLinks(context(officeA, lawyerA), { caseId: caseA, limit: 20, activeOnly: true });
  assert.equal(links.jobs[0]?.id, queued.job.id);
  assert.equal(links.completedJobs[0]?.id, queued.job.id);
});

test("refresh: an unconfirmed link cannot spend a request against a court", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  const installation = await source();
  const { link } = await createCaseLink({
    officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id,
    cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: false,
  });

  await assert.rejects(
    () => runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId: link.id }),
    (error: unknown) => error instanceof CapabilityError && error.code === "APPROVAL_REQUIRED",
  );

  await confirmCaseLink(officeA, link.id, lawyerA, "confirmed");
  const queued = await runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId: link.id }) as { job: { id: string; status: string }; created: boolean };
  assert.equal(queued.created, true);
  assert.equal(queued.job.status, "queued", "a coleta nunca roda dentro da requisição");

  // A second click while the first is pending reuses the job instead of queueing another.
  const repeated = await runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId: link.id }) as typeof queued;
  assert.equal(repeated.created, false);
  assert.equal(repeated.job.id, queued.job.id);
});

test("refresh: a source whose terms are unclear is not collected from", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  const installation = await source({ permissions: { query: "nao_esclarecido", cache: "nao_esclarecido" } });
  const { link } = await createCaseLink({
    officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id,
    cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true,
  });

  await assert.rejects(
    () => runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId: link.id }),
    (error: unknown) => error instanceof CapabilityError && error.code === "NOT_READY",
  );
});

test("collection: originals, publications and alerts land together and a replay adds nothing", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  (await clearQueue());
  const installation = await source();
  const { link } = await createCaseLink({
    officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id,
    cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true,
  });
  stub([{ installationId: installation.id, numero: VALID, body: fixture("djen-page-1.json") }]);

  await runCapability(context(officeA, lawyerA), "k5_judicial_request_refresh", { linkId: link.id });
  const first = await processNextJudicialJob();
  assert.equal(first?.status, "completed");
  assert.equal(first?.inserted, 3);
  assert.equal(first?.alerts, 3);

  const snapshots = (await testDb.prepare("SELECT count(*) AS n FROM judicial_snapshot WHERE office_id = ?").get(officeA)) as { n: number };
  assert.equal(snapshots.n, 1, "o original da página foi preservado");

  const publications = await runCapability(context(officeA, lawyerA), "k5_judicial_list_publications", { caseId: caseA }) as { publications: Array<{ id: string; snapshotId?: string }> };
  assert.equal(publications.publications.length, 3);

  // Running the identical window again is exactly what a retry does. It must be inert.
  (await clearBudget());
  const { job } = await enqueueJob({
    officeId: officeA, installationId: installation.id, linkId: link.id,
    kind: "manual", operation: "listChanges",
    request: { cnjNumbers: [VALID] }, windowFrom: TODAY, windowTo: TODAY,
  });
  const replay = await processNextJudicialJob();
  assert.equal(replay?.jobId, job.id);
  assert.equal(replay?.inserted, 0, "nenhuma publicação duplicada");
  assert.equal(replay?.duplicates, 3);
  assert.equal(replay?.alerts, 0, "e nenhum alerta repetido");

  const alerts = await runCapability(context(officeA, lawyerA), "k5_judicial_list_alerts", {}) as { alerts: Array<{ eventKind: string }> };
  assert.equal(alerts.alerts.length, 3);
  assert.equal(alerts.alerts.every((alert) => alert.eventKind === "new_publication"), true);
});

test("collection: a backfill finding announces history, not news from today", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  (await clearQueue());
  const installation = await source();
  const { link } = await createCaseLink({
    officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id,
    cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true,
  });
  stub([{ installationId: installation.id, numero: VALID, from: "2026-08-01", to: "2026-08-31", body: fixture("djen-page-1.json") }]);

  await enqueueJob({
    officeId: officeA, installationId: installation.id, linkId: link.id,
    kind: "backfill", operation: "listChanges",
    request: { cnjNumbers: [VALID] }, windowFrom: "2026-08-01", windowTo: "2026-08-31",
  });
  const outcome = await processNextJudicialJob();
  assert.equal(outcome?.status, "completed");

  const alerts = await runCapability(context(officeA, lawyerA), "k5_judicial_list_alerts", {}) as { alerts: Array<{ eventKind: string }> };
  // A month of history arriving at once must not read as a storm of today's updates.
  assert.equal(alerts.alerts.length, 3);
  assert.equal(alerts.alerts.every((alert) => alert.eventKind === "historical_publication"), true);
});

test("collection: an errata is a new version related to the original, never an overwrite", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  (await clearQueue());
  const installation = await source();
  const { link } = await createCaseLink({
    officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id,
    cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true,
  });

  stub([{ installationId: installation.id, numero: VALID, body: fixture("djen-page-1.json") }]);
  await enqueueJob({ officeId: officeA, installationId: installation.id, linkId: link.id, kind: "manual", operation: "listChanges", request: { cnjNumbers: [VALID] }, windowFrom: TODAY, windowTo: TODAY });
  await processNextJudicialJob();

  (await clearBudget());
  stub([{ installationId: installation.id, numero: VALID, body: fixture("djen-errata.json") }]);
  await enqueueJob({ officeId: officeA, installationId: installation.id, linkId: link.id, kind: "manual", operation: "listChanges", request: { cnjNumbers: [VALID] }, windowFrom: TODAY, windowTo: TODAY });
  const outcome = await processNextJudicialJob();
  assert.equal(outcome?.inserted, 1);

  const rows = (await testDb.prepare(
    "SELECT revision_kind, supersedes_id, version FROM judicial_publication WHERE office_id = ? AND revision_kind = 'errata'",
  ).all(officeA)) as Array<{ revision_kind: string; supersedes_id: string | null; version: number }>;
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].supersedes_id, null, "a errata aponta para a publicação que corrige");
  assert.equal(rows[0].version, 2);

  // The original is still there, unchanged: the record of what was first published survives.
  const originals = (await testDb.prepare(
    "SELECT count(*) AS n FROM judicial_publication WHERE office_id = ? AND revision_kind = 'original'",
  ).get(officeA)) as { n: number };
  assert.equal(originals.n, 3);

  const alerts = await runCapability(context(officeA, lawyerA), "k5_judicial_list_alerts", {}) as { alerts: Array<{ eventKind: string }> };
  assert.equal(alerts.alerts.some((alert) => alert.eventKind === "correction"), true);
});

test("collection: two offices tracking the same proceeding keep separate evidence", async () => {
  const { officeA, officeB, lawyerA, lawyerB, caseA, caseB } = (await seed());
  (await clearQueue());
  const installation = await source();
  const linkA = (await createCaseLink({ officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id, cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true })).link;
  const linkB = (await createCaseLink({ officeId: officeB, userId: lawyerB, caseId: caseB, installationId: installation.id, cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true })).link;

  stub([{ installationId: installation.id, numero: VALID, body: fixture("djen-page-1.json") }]);
  await enqueueJob({ officeId: officeA, installationId: installation.id, linkId: linkA.id, kind: "manual", operation: "listChanges", request: { cnjNumbers: [VALID] }, windowFrom: TODAY, windowTo: TODAY });
  await enqueueJob({ officeId: officeB, installationId: installation.id, linkId: linkB.id, kind: "manual", operation: "listChanges", request: { cnjNumbers: [VALID] }, windowFrom: TODAY, windowTo: TODAY });
  await processNextJudicialJob();
  (await clearBudget());
  await processNextJudicialJob();

  const forA = await runCapability(context(officeA, lawyerA), "k5_judicial_list_publications", {}) as { publications: Array<{ id: string }> };
  const forB = await runCapability(context(officeB, lawyerB), "k5_judicial_list_publications", {}) as { publications: Array<{ id: string }> };
  assert.equal(forA.publications.length, 3);
  assert.equal(forB.publications.length, 3);

  // Same gazette, same text, two offices: no row and no cached snapshot is shared between them.
  const idsA = new Set(forA.publications.map((item) => item.id));
  assert.equal(forB.publications.some((item) => idsA.has(item.id)), false);

  await assert.rejects(
    () => runCapability(context(officeA, lawyerA), "k5_judicial_get_publication", { publicationId: forB.publications[0].id }),
    (error: unknown) => error instanceof CapabilityError && error.code === "NOT_FOUND",
  );
});

test("evidence: an opened publication carries its origin and is labelled untrusted", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  (await clearQueue());
  const installation = await source();
  const { link } = await createCaseLink({ officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id, cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true });
  stub([{ installationId: installation.id, numero: VALID, body: fixture("djen-page-1.json") }]);
  await enqueueJob({ officeId: officeA, installationId: installation.id, linkId: link.id, kind: "manual", operation: "listChanges", request: { cnjNumbers: [VALID] }, windowFrom: TODAY, windowTo: TODAY });
  await processNextJudicialJob();

  const list = await runCapability(context(officeA, lawyerA), "k5_judicial_list_publications", {}) as {
    publications: Array<{ id: string; collectedAt: string; madeAvailableOn: string | null }>;
    untrustedContent: true;
  };
  assert.equal(list.untrustedContent, true);
  const opened = await runCapability(context(officeA, lawyerA), "k5_judicial_get_publication", { publicationId: list.publications[0].id }) as {
    body: string; snapshotId: string; untrustedContent: true; publication: { collectedAt: string };
  };

  assert.equal(opened.untrustedContent, true);
  assert.notEqual(opened.snapshotId, "", "toda publicação resolve para o original preservado");
  assert.notEqual(opened.publication.collectedAt, null, "quando o Lume consultou é um campo próprio");

  // The injection-shaped text in the fixture is returned as data, with nothing acting on it.
  const injected = list.publications.find((item) => item.madeAvailableOn === "2026-09-10");
  assert.notEqual(injected, undefined);
});

test("scheduler: losing the membership that authorized a subscription suspends it", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  const installation = await source();
  const { link } = await createCaseLink({ officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id, cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true });
  const { subscription } = await createSubscription({
    officeId: officeA, installationId: installation.id, linkId: link.id,
    targetKind: "publications_by_case", authorizedBy: lawyerA,
  });
  assert.deepEqual(await subscriptionStillAuthorized((await findSubscriptionById(subscription.id))!), { ok: true });

  (await testDb.prepare("DELETE FROM office_member WHERE user_id = ? AND office_id = ?").run(lawyerA, officeA));

  const revoked = await subscriptionStillAuthorized((await findSubscriptionById(subscription.id))!);
  assert.equal(revoked.ok, false);

  await scheduleDueSubscriptions();
  assert.equal((await findSubscriptionById(subscription.id))?.status, "suspended");
  assert.equal((await listDueSubscriptions()).some((entry) => entry.id === subscription.id), false);
});

test("unlinking: collection stops and the evidence already gathered is kept", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  (await clearQueue());
  const installation = await source();
  const { link } = await createCaseLink({ officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id, cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true });
  const { subscription } = await createSubscription({
    officeId: officeA, installationId: installation.id, linkId: link.id,
    targetKind: "publications_by_case", authorizedBy: lawyerA,
  });
  stub([{ installationId: installation.id, numero: VALID, body: fixture("djen-page-1.json") }]);
  await enqueueJob({ officeId: officeA, installationId: installation.id, linkId: link.id, kind: "manual", operation: "listChanges", request: { cnjNumbers: [VALID] }, windowFrom: TODAY, windowTo: TODAY });
  await processNextJudicialJob();

  const pending = (await enqueueJob({ officeId: officeA, installationId: installation.id, linkId: link.id, kind: "refresh", operation: "listChanges", request: {}, windowFrom: TODAY, windowTo: TODAY })).job;
  assert.equal(await unlinkCase(officeA, link.id), true);

  assert.equal((await findSubscriptionById(subscription.id))?.status, "cancelled", "a autorização recorrente cai junto");
  assert.equal((await findJob(officeA, pending.id))?.status, "cancelled");
  assert.equal((await listCaseLinks(officeA, { activeOnly: true })).some((item) => item.id === link.id), false);

  // The publications stay: they are evidence of what a gazette published, not a consequence of
  // the link still existing.
  const kept = (await testDb.prepare("SELECT count(*) AS n FROM judicial_publication WHERE office_id = ?").get(officeA)) as { n: number };
  assert.equal(kept.n, 3);
});

test("authorization: a membership revoked mid-turn stops the next judicial write", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  const installation = await source();
  const trusted = context(officeA, lawyerA);

  await runCapability(trusted, "k5_judicial_link_case", { caseId: caseA, installationId: installation.id, number: VALID, degree: "first" });
  (await testDb.prepare("DELETE FROM office_member WHERE user_id = ? AND office_id = ?").run(lawyerA, officeA));

  // The context was built before the removal; the check is re-read, not trusted from earlier.
  await assert.rejects(
    async () => runCapability(trusted, "k5_judicial_link_case", { caseId: caseA, installationId: installation.id, number: VALID_OTHER, degree: "first" }),
    (error: unknown) => error instanceof CapabilityError && error.code === "FORBIDDEN",
  );
});

test("collector: malformed upstream response is preserved in judicial_snapshot when job is quarantined", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  (await clearQueue());
  (await clearBudget());
  const installation = await source();
  const { link } = await createCaseLink({
    officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id,
    cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true,
  });

  const malformedBody = fixture("djen-schema-changed.json");
  stub([{ installationId: installation.id, numero: VALID, body: malformedBody }]);

  const { job } = await enqueueJob({
    officeId: officeA, installationId: installation.id, linkId: link.id,
    kind: "manual", operation: "listChanges",
    request: { cnjNumbers: [VALID] }, windowFrom: TODAY, windowTo: TODAY,
  });

  const outcome = await processNextJudicialJob();
  assert.equal(outcome?.status, "quarantined");
  assert.equal((await findJob(officeA, job.id))?.status, "quarantined");

  // The malformed response MUST be preserved in judicial_snapshot for operator diagnosis
  const snapshot = (await testDb.prepare(
    "SELECT payload, sha256 FROM judicial_snapshot WHERE office_id = ? AND job_id = ?",
  ).get(officeA, job.id)) as { payload: string; sha256: string } | undefined;

  assert.notEqual(snapshot, undefined, "o snapshot da resposta malformada deve estar salvo");
  assert.equal(snapshot?.payload, malformedBody);
});

test("scheduler: an individual case subscription schedules collection only for that case's linked CNJ", async () => {
  const { officeA, lawyerA, caseA, caseB } = (await seed());
  const installation = await source();
  const linkA = (await createCaseLink({ officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id, cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true })).link;
  await createCaseLink({ officeId: officeA, userId: lawyerA, caseId: caseB, installationId: installation.id, cnjNumber: VALID_OTHER, nativeNumber: null, degree: "first", confirmed: true });

  (await clearQueue());
  const { subscription } = await createSubscription({
    officeId: officeA, installationId: installation.id, linkId: linkA.id,
    targetKind: "publications_by_case", authorizedBy: lawyerA,
  });

  const outcome = await scheduleDueSubscriptions();
  assert.equal(outcome.queued, 1);

  const queuedJob = (await testDb.prepare(
    "SELECT request FROM judicial_sync_job WHERE office_id = ? AND subscription_id = ?",
  ).get(officeA, subscription.id)) as { request: string };

  const parsedRequest = JSON.parse(queuedJob.request) as { cnjNumbers: string[] };
  assert.deepEqual(parsedRequest.cnjNumbers, [VALID], "apenas o CNJ vinculado a esta assinatura deve ser consultado");
  assert.equal(parsedRequest.cnjNumbers.includes(VALID_OTHER), false, "não deve incluir o CNJ do outro caso");
});

test("collector: budget is reserved and enforced for each physical transport request", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  (await clearQueue());
  (await clearBudget());
  // Set rateLimit high so spacing doesn't block, but dailyRequestBudget is strictly 2
  const installation = await source({ rateLimitPerMinute: 600, dailyRequestBudget: 2 });
  const { link } = await createCaseLink({
    officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id,
    cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: true,
  });

  stub([
    { installationId: installation.id, numero: VALID, body: fixture("djen-empty.json") },
    { installationId: installation.id, numero: VALID_OTHER, body: fixture("djen-empty.json") },
  ]);

  await enqueueJob({
    officeId: officeA, installationId: installation.id, linkId: link.id,
    kind: "manual", operation: "listChanges",
    request: { cnjNumbers: [VALID, VALID_OTHER] }, windowFrom: TODAY, windowTo: TODAY,
  });

  await processNextJudicialJob();
  // 2 physical transport requests were made (1 for VALID, 1 for VALID_OTHER)
  assert.equal(await requestsUsedToday(officeA, installation.id), 2);

  // Now daily budget (2) is completely exhausted. A third request must fail immediately.
  const { job: job2 } = await enqueueJob({
    officeId: officeA, installationId: installation.id, linkId: link.id,
    kind: "manual", operation: "listChanges",
    request: { cnjNumbers: [VALID] }, windowFrom: TODAY, windowTo: TODAY,
  });

  const outcome2 = await processNextJudicialJob();
  assert.equal(outcome2?.status, "retrying");
  assert.equal((await findJob(officeA, job2.id))?.errorCode, "rate_limited");
  assert.match((await findJob(officeA, job2.id))?.errorMessage ?? "", /Orçamento diário/);
});

test("scheduler: scheduleBackfill rejects unconfirmed case link rather than doing an unauthorized broad sweep", async () => {
  const { officeA, lawyerA, caseA } = (await seed());
  const installation = await source();
  const { link: pendingLink } = await createCaseLink({
    officeId: officeA, userId: lawyerA, caseId: caseA, installationId: installation.id,
    cnjNumber: VALID, nativeNumber: null, degree: "first", confirmed: false,
  });

  await assert.rejects(
    () => scheduleBackfill({
      officeId: officeA,
      installationId: installation.id,
      linkId: pendingLink.id,
    }),
    (error: unknown) => error instanceof ConnectorError && error.code === "human_action_required",
  );
});
