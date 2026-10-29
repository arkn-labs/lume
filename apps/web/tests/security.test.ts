import { testDb } from "./test-setup";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import type { WorkspaceContext } from "../src/lib/application/context";
import * as vaultService from "../src/lib/application/vault-service";
import * as approvalsService from "../src/lib/application/approvals-service";
import * as uploadsService from "../src/lib/application/uploads-service";
import { objectStorage, resetObjectStorageForTests, storageKey } from "../src/lib/storage";
import { findVaultDocument, listVaultDocuments, retryVaultDocument, VaultHttpError } from "../src/lib/vault";

async function seedOffices() {
  const userLawyer = randomUUID();
  const userAdmin = randomUUID();
  const userOfficeB = randomUUID();
  const officeA = randomUUID();
  const officeB = randomUUID();
  const officeAdmin = randomUUID();

  (await testDb.prepare("INSERT INTO user (id, email, name) VALUES (?, ?, ?), (?, ?, ?), (?, ?, ?)").run(
    userLawyer, `lawyer-${randomUUID()}@alfa.test`, "Lawyer Alfa",
    userAdmin, `admin-${randomUUID()}@alfa.test`, "Admin Alfa",
    userOfficeB, `user-${randomUUID()}@beta.test`, "User Beta",
  ));
  (await testDb.prepare("INSERT INTO office (id, name) VALUES (?, ?), (?, ?), (?, ?)").run(officeA, "Alfa", officeB, "Beta", officeAdmin, "Associado"));
  (await testDb.prepare("INSERT INTO office_member (id, office_id, user_id) VALUES (?, ?, ?), (?, ?, ?), (?, ?, ?)").run(
    randomUUID(), officeA, userLawyer,
    randomUUID(), officeAdmin, userAdmin,
    randomUUID(), officeB, userOfficeB,
  ));

  return {
    lawyer: { officeId: officeA, userId: userLawyer } as WorkspaceContext,
    admin: { officeId: officeAdmin, userId: userAdmin } satisfies WorkspaceContext,
    beta: { officeId: officeB, userId: userOfficeB } as WorkspaceContext,
    officeA,
  };
}

function seedUpload(context: WorkspaceContext, name = "documento.pdf") {
  const file = new File([Buffer.from(`conteudo-${randomUUID()}`)], name, { type: "application/pdf" });
  return uploadsService.createUploadRef(context, file);
}

test("storage: the Worker R2 binding is preferred without S3 credentials", async () => {
  const previous = { ...process.env };
  process.env.VAULT_STORAGE_BACKEND = "r2";
  delete process.env.R2_BUCKET;
  delete process.env.R2_ACCOUNT_ID;
  delete process.env.R2_ACCESS_KEY_ID;
  delete process.env.R2_SECRET_ACCESS_KEY;

  const objects = new Map<string, Uint8Array>();
  resetObjectStorageForTests(undefined, {
    async put(key, value) {
      objects.set(key, value instanceof Blob ? new Uint8Array(await value.arrayBuffer())
        : new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice());
    },
    async get(key) {
      const value = objects.get(key);
      return value ? { body: new Blob([value.slice()]).stream(), arrayBuffer: async () => value.slice().buffer } : null;
    },
    async delete(key) {
      objects.delete(key);
    },
  });

  try {
    const storage = await objectStorage();
    const key = storageKey(randomUUID(), randomUUID(), ".txt");
    await storage.put(key, Buffer.from("binding-r2"));
    assert.equal((await storage.get(key)).toString(), "binding-r2");
    assert.ok(storage.getStream);
    assert.equal(await new Response(await storage.getStream(key)).text(), 'binding-r2');
    await storage.delete(key);
    await assert.rejects(() => storage.get(key), /não encontrado/);
    const { lawyer } = await seedOffices();
    const upload = await uploadsService.createUploadRef(lawyer, new File(['binding-file'], 'via-binding.txt'));
    assert.equal((await storage.get(upload.storageKey)).toString(), 'binding-file');
    assert.equal(upload.sha256, createHash('sha256').update('binding-file').digest('hex'));
    await storage.delete(upload.storageKey);
    await testDb.prepare('DELETE FROM vault_upload_ref WHERE id=?').run(upload.id);
  } finally {
    process.env = previous;
    resetObjectStorageForTests(undefined);
  }
});

test("retry: a document left in the queue can be requeued, a live one cannot", async () => {
  const { lawyer, officeA } = (await seedOffices());
  const upload = await seedUpload(lawyer, "parado.pdf");
  const documentId = (await vaultService.ingestUpload(lawyer, { uploadRef: upload.id, scope: "library" })).document.id;

  assert.equal((await findVaultDocument(officeA, documentId, null))?.status, "queued");
  await retryVaultDocument(officeA, documentId);
  assert.equal((await findVaultDocument(officeA, documentId, null))?.status, "queued", "still claimable");

  (await testDb.prepare("UPDATE vault_document SET status='processing' WHERE id=?").run(documentId));
  await assert.rejects(
    () => retryVaultDocument(officeA, documentId),
    (error: unknown) => error instanceof VaultHttpError && error.status === 409,
  );
});

async function approved(context: WorkspaceContext, capability: string, input: Record<string, unknown>) {
  const proposal = await approvalsService.createApprovalProposal(context, capability, input);
  await approvalsService.approveProposal(context, proposal.id);
  return proposal.id;
}

test("case deletion: the documents filed in a case go with it", async () => {
  const { lawyer, officeA } = (await seedOffices());
  const created = (await vaultService.createCase(lawyer, { name: "Simons vs Hugsfield" })).case;
  const upload = await seedUpload(lawyer, "peticao.pdf");
  const documentId = (await vaultService.ingestUpload(lawyer, { uploadRef: upload.id, scope: "case", caseId: created.id })).document.id;
  (await testDb.prepare("INSERT INTO vault_document_chunk (id, document_id, office_id, ordinal, stable_reference, content) VALUES (?, ?, ?, 0, 'página:1', 'texto')")
    .run(randomUUID(), documentId, officeA));

  await vaultService.deleteCase(lawyer, { caseId: created.id, approvalId: await approved(lawyer, "k5_vault_delete_case", { caseId: created.id }) });

  assert.equal(await findVaultDocument(officeA, documentId, null), undefined, "gone from every live lookup");
  assert.equal((await listVaultDocuments(officeA, null, {})).length, 0, "and from the list the interface renders");
  const chunks = (await testDb.prepare("SELECT count(*) AS n FROM vault_document_chunk WHERE document_id=?").get(documentId)) as { n: number };
  assert.equal(Number(chunks.n), 0, "searchability is lost in the same batch as the tombstone");

  const queued = (await testDb.prepare("SELECT target_kind AS kind FROM vault_deletion_queue WHERE office_id=? AND completed_at IS NULL").all(officeA)) as Array<{ kind: string }>;
  assert.ok(queued.some((row) => row.kind === "vector_document"), "the index entry is queued for removal");
  assert.ok(queued.some((row) => row.kind === "object"), "so are the stored bytes");
});

test("approval responses omit tenant ids and the stored input", () => {
  const dto = approvalsService.publicApproval({
    id: "a1", office_id: "o1", user_id: "u1", capability_name: "k5_vault_delete_case", normalized_input: "{}",
    target_resource_id: "c1", target_version: null, status: "pending", expires_at: 0, created_at: "2026-09-23", consumed_at: null,
  });
  assert.deepEqual(Object.keys(dto).sort(), ["capabilityName", "conversationId", "createdAt", "expiresAt", "id", "status", "targetResourceId"]);
  assert.equal(dto.expiresAt, "1970-01-01T00:00:00.000Z");
});
