import './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { runIntegrationPass, IntegrationPassError } from '../src/lib/integration-pass';
import { database, authStore } from '../src/lib/database';

test('trabalho pesado no Node não bloqueia a passagem saudável de WhatsApp e e-mail', async () => {
  await (await authStore()).query('UPDATE integration_circuit SET probe_after=CURRENT_TIMESTAMP');
  let release!: () => void, entered!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const started = new Promise<void>(resolve => { entered = resolve; });
  const heavy = runIntegrationPass(database, [{ name: 'drive_import', async run() { entered(); await gate; } }], 'node');
  await started;
  try {
    const results = await runIntegrationPass(database, [{ name: 'whatsapp', async run() { return 'sent'; } }]);
    assert.deepEqual(results, [{ name: 'whatsapp', status: 'completed', value: 'sent' }]);
    await assert.rejects(runIntegrationPass(database, [{ name: 'drive_import', async run() { assert.fail(); } }], 'node'), IntegrationPassError);
  } finally { release(); await heavy; }
});

test('circuito reserva uma única passagem e mantém espera durável após falha de escrita', async () => {
  const pool = await authStore();
  await pool.query('UPDATE integration_circuit SET probe_after=CURRENT_TIMESTAMP');
  let sends = 0;
  await assert.rejects(runIntegrationPass(database, [
    { name: 'read_only', async run() { throw Object.assign(new Error('read only'), { code: '25006' }); } },
    { name: 'send', async run() { sends++; } },
  ]), IntegrationPassError);
  assert.equal((await pool.query("SELECT probe_after>CURRENT_TIMESTAMP+INTERVAL '14 minutes' AS delayed FROM integration_circuit WHERE id=1")).rows[0].delayed, true);
  for (let i = 0; i < 10; i++) await assert.rejects(runIntegrationPass(database, [{ name: 'send', async run() { sends++; } }]), IntegrationPassError);
  assert.equal(sends, 0);
});
