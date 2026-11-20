import { testDb } from "./test-setup";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import { makeZip } from "client-zip";

import type { WorkspaceContext } from "../src/lib/application/context";
import * as vaultService from "../src/lib/application/vault-service";
import * as uploadsService from "../src/lib/application/uploads-service";
import { officeExportEntries } from "../src/lib/office-export";
import { objectStorage, storageKey } from "../src/lib/storage";

async function seedOffice(label: string): Promise<WorkspaceContext> {
  const userId = randomUUID();
  const officeId = randomUUID();
  await testDb.prepare("INSERT INTO user (id, email, name) VALUES (?, ?, ?)").run(userId, `${label}-${randomUUID()}@lume.test`, label);
  await testDb.prepare("INSERT INTO office (id, name) VALUES (?, ?)").run(officeId, `${label} Advocacia`);
  await testDb.prepare("INSERT INTO office_member (id, office_id, user_id) VALUES (?, ?, ?)").run(randomUUID(), officeId, userId);
  await testDb.prepare("INSERT INTO crm_client (id, office_id, name, stage, created_at, updated_at) VALUES (?, ?, ?, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)")
    .run(randomUUID(), officeId, `Cliente de ${label}`);
  return { officeId, userId } as WorkspaceContext;
}

/** File names and bytes of a stored (uncompressed) ZIP, read from its central directory. */
function entries(zip: Buffer) {
  const files = new Map<string, Buffer>();
  for (let at = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])); at >= 0; at = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), at + 4)) {
    const nameLength = zip.readUInt16LE(at + 28);
    const name = zip.subarray(at + 46, at + 46 + nameLength).toString('utf8');
    const local = zip.readUInt32LE(at + 42);
    const size = zip.readUInt32LE(at + 20);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    files.set(name, zip.subarray(start, start + size));
  }
  return files;
}

test("export: each version is checked against its own content policy, not the active one's", async () => {
  const office = await seedOffice("Alfa");
  const caseId = (await vaultService.createCase(office, { name: "Caso versionado" })).case.id;
  const ref = await uploadsService.createUploadRef(office, new File(["primeira versão"], "versao-restrita.txt", { type: "text/plain" }));
  const { document } = await vaultService.ingestUpload(office, { uploadRef: ref.id, scope: "case", caseId });
  const first = (await testDb.prepare("SELECT id, stored_name, sha256 FROM vault_document_version WHERE document_id=? AND version=1")
    .get<{ id: string; stored_name: string; sha256: string }>(document.id))!;
  // A policy whose digest names other bytes is visible to no one.
  await testDb.prepare(`UPDATE vault_document_version SET is_active=0, content_policy='{"digest":"outros-bytes"}'::jsonb WHERE id=?`).run(first.id);
  const second = randomUUID();
  await testDb.prepare("INSERT INTO vault_document_version(id,office_id,document_id,version,original_name,stored_name,mime_type,byte_size,sha256,created_by,is_active) VALUES(?,?,?,2,?,?,?,?,?,?,1)")
    .run(second, office.officeId, document.id, "versao-atual.txt", first.stored_name, "text/plain", 16, first.sha256, office.userId);
  await testDb.prepare("UPDATE vault_document SET original_name='versao-atual.txt' WHERE id=?").run(document.id);

  const versions = entries(Buffer.from(await new Response(makeZip(officeExportEntries(office))).arrayBuffer())).get("dados/documentos-versoes.jsonl")!.toString("utf8");
  assert.ok(versions.includes(second), "the active version is exported");
  assert.ok(!versions.includes(first.id) && !versions.includes("versao-restrita.txt"), "the older version its own policy hides stays out");
});

test("office export includes office-scoped portal records and active file bytes without secret hashes or removed file bytes", async () => {
  const mine = await seedOffice("Portal Export A");
  const other = await seedOffice("Portal Export B");
  const myClient = (await testDb.prepare("SELECT id, name FROM crm_client WHERE office_id=?").get<{ id: string; name: string }>(mine.officeId))!;
  const otherClient = (await testDb.prepare("SELECT id FROM crm_client WHERE office_id=?").get<{ id: string }>(other.officeId))!;

  const secretHash = `secret-token-hash-${randomUUID()}`;
  const myAccess = randomUUID(), otherAccess = randomUUID();
  await testDb.prepare(`INSERT INTO client_portal_access (id, office_id, client_id, email, token_hash, invited_by, invite_delivery)
    VALUES (?, ?, ?, 'cliente-a@portal.test', ?, ?, 'sent')`).run(myAccess, mine.officeId, myClient.id, secretHash, mine.userId);
  await testDb.prepare(`INSERT INTO client_portal_access (id, office_id, client_id, email, token_hash, invited_by)
    VALUES (?, ?, ?, 'cliente-b@portal.test', ?, ?)`).run(otherAccess, other.officeId, otherClient.id, `other-hash-${randomUUID()}`, other.userId);

  const storage = await objectStorage();
  const activeBytes = Buffer.from("%PDF-1.4\n%portal-active-pdf\n");
  const removedBytes = Buffer.from("%PDF-1.4\n%portal-removed-pdf\n");
  const otherBytes = Buffer.from("%PDF-1.4\n%portal-other-office\n");
  const activeId = randomUUID(), removedId = randomUUID(), otherFileId = randomUUID();
  const activeKey = storageKey(mine.officeId, activeId, ".pdf");
  const removedKey = storageKey(mine.officeId, removedId, ".pdf");
  const otherKey = storageKey(other.officeId, otherFileId, ".pdf");
  await storage.put(activeKey, activeBytes);
  await storage.put(removedKey, removedBytes);
  await storage.put(otherKey, otherBytes);
  const sha = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");

  await testDb.prepare(`INSERT INTO client_portal_file (id, office_id, client_id, kind, name, mime_type, byte_size, storage_key, sha256, created_by, idempotency_key)
    VALUES (?, ?, ?, 'published', 'Procuracao.pdf', 'application/pdf', ?, ?, ?, ?, ?)`).run(activeId, mine.officeId, myClient.id, activeBytes.length, activeKey, sha(activeBytes), mine.userId, randomUUID());
  await testDb.prepare(`INSERT INTO client_portal_file (id, office_id, client_id, kind, name, mime_type, byte_size, storage_key, sha256, created_by, idempotency_key, revoked_at)
    VALUES (?, ?, ?, 'published', 'Retirado.pdf', 'application/pdf', ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`).run(removedId, mine.officeId, myClient.id, removedBytes.length, removedKey, sha(removedBytes), mine.userId, randomUUID());
  await testDb.prepare(`INSERT INTO client_portal_file (id, office_id, client_id, kind, name, mime_type, byte_size, storage_key, sha256, created_by, idempotency_key)
    VALUES (?, ?, ?, 'published', 'Outro.pdf', 'application/pdf', ?, ?, ?, ?, ?)`).run(otherFileId, other.officeId, otherClient.id, otherBytes.length, otherKey, sha(otherBytes), other.userId, randomUUID());

  const sigId = randomUUID(), otherSigId = randomUUID();
  await testDb.prepare(`INSERT INTO portal_signature_request (id, office_id, client_id, file_id, title, document_sha256, requested_by, idempotency_key)
    VALUES (?, ?, ?, ?, 'Assinar procuracao', ?, ?, ?)`).run(sigId, mine.officeId, myClient.id, activeId, sha(activeBytes), mine.userId, randomUUID());
  await testDb.prepare(`INSERT INTO portal_signature_request (id, office_id, client_id, file_id, title, document_sha256, requested_by, idempotency_key)
    VALUES (?, ?, ?, ?, 'Assinar outro', ?, ?, ?)`).run(otherSigId, other.officeId, otherClient.id, otherFileId, sha(otherBytes), other.userId, randomUUID());

  const msgId = randomUUID(), otherMsgId = randomUUID();
  await testDb.prepare(`INSERT INTO portal_message (id, office_id, client_id, sender_kind, sender_user_id, body, idempotency_key)
    VALUES (?, ?, ?, 'office', ?, 'Ola do escritorio A', ?)`).run(msgId, mine.officeId, myClient.id, mine.userId, randomUUID());
  await testDb.prepare(`INSERT INTO portal_message (id, office_id, client_id, sender_kind, sender_user_id, body, idempotency_key)
    VALUES (?, ?, ?, 'office', ?, 'Mensagem de outro escritorio', ?)`).run(otherMsgId, other.officeId, otherClient.id, other.userId, randomUUID());

  const taskId = randomUUID(), otherTaskId = randomUUID();
  await testDb.prepare(`INSERT INTO portal_task (id, office_id, client_id, title, description, wants_file, created_by, idempotency_key)
    VALUES (?, ?, ?, 'Enviar RG', 'Frente e verso', TRUE, ?, ?)`).run(taskId, mine.officeId, myClient.id, mine.userId, randomUUID());
  await testDb.prepare(`INSERT INTO portal_task (id, office_id, client_id, title, created_by, idempotency_key)
    VALUES (?, ?, ?, 'Pendencia outro escritorio', ?, ?)`).run(otherTaskId, other.officeId, otherClient.id, other.userId, randomUUID());

  const archive = entries(Buffer.from(await new Response(makeZip(officeExportEntries(mine))).arrayBuffer()));

  const accesses = archive.get("dados/portal-cliente-acessos.jsonl")!.toString("utf8");
  assert.ok(accesses.includes(myAccess) && accesses.includes("cliente-a@portal.test"));
  assert.ok(!accesses.includes(otherAccess) && !accesses.includes("cliente-b@portal.test"));
  assert.ok(!accesses.includes(secretHash) && !accesses.includes("token_hash"), "token hashes must never leave in the export");

  const filesMeta = archive.get("dados/portal-cliente-arquivos.jsonl")!.toString("utf8");
  const fileRows = filesMeta.trim().split("\n").map(line => JSON.parse(line) as { id: string; revoked_at: string | null });
  assert.deepEqual(fileRows.map(row => row.id).sort(), [activeId, removedId].sort());
  assert.ok(fileRows.find(row => row.id === removedId)?.revoked_at, "removed file metadata marks revoked_at");
  assert.ok(!filesMeta.includes(otherFileId) && !filesMeta.includes("storage_key"));

  const sigs = archive.get("dados/portal-cliente-assinaturas.jsonl")!.toString("utf8");
  assert.ok(sigs.includes(sigId) && sigs.includes("Assinar procuracao") && !sigs.includes(otherSigId));

  const msgs = archive.get("dados/portal-cliente-mensagens.jsonl")!.toString("utf8");
  assert.ok(msgs.includes(msgId) && msgs.includes("Ola do escritorio A") && !msgs.includes(otherMsgId));

  const tasks = archive.get("dados/portal-cliente-pendencias.jsonl")!.toString("utf8");
  assert.ok(tasks.includes(taskId) && tasks.includes("Enviar RG") && !tasks.includes(otherTaskId));

  assert.deepEqual(archive.get(`portal/${myClient.name}/Procuracao.pdf`), activeBytes, "active portal file bytes are included under portal/");
  assert.equal(archive.has(`portal/${myClient.name}/Retirado.pdf`), false, "removed portal files are omitted from portal/ bytes");
  assert.ok(![...archive.keys()].some(name => name.includes("Outro.pdf")), "other office portal files never enter portal/");
});
