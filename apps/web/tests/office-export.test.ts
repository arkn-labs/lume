import { testDb } from "./test-setup";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { makeZip } from "client-zip";

import type { WorkspaceContext } from "../src/lib/application/context";
import * as vaultService from "../src/lib/application/vault-service";
import * as uploadsService from "../src/lib/application/uploads-service";
import { officeExportEntries } from "../src/lib/office-export";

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
