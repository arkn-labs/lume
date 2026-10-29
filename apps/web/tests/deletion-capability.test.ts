import assert from 'node:assert/strict';
import test from 'node:test';
import { isDeletionCapability } from '../src/lib/capabilities/contracts';

test('deletion capabilities are recognized by name', () => {
  for (const name of [
    'k5_vault_delete_case', 'k5_vault_delete_folder', 'k5_vault_delete_document',
    'k5_artifacts_delete', 'k5_conversations_delete', 'k5_notifications_delete_all',
    'k5_portal_remove_file', 'k5_research_remove_reference', 'k5_gmail_delete_draft',
    'k5_platform_delete_connection',
  ]) assert.equal(isDeletionCapability(name), true, name);
});

test('non-deletion capabilities are not treated as deletions', () => {
  for (const name of [
    'k5_vault_list_documents', 'k5_vault_create_folder', 'k5_knowledge_search',
    'k5_artifacts_get', 'k5_artifacts_restore_version', 'k5_vault_update_document',
  ]) assert.equal(isDeletionCapability(name), false, name);
});
