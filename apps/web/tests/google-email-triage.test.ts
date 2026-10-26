import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { googleFixture, installFakeGoogle, respond } from './google-fixture';
import { connectionSettings } from '../src/lib/typesafe/contracts';
import { connectionView, saveConnection } from '../src/lib/typesafe/config';
import type { DecisionRequest } from '../src/lib/typesafe/client';
import { triageMail } from '../src/lib/google/gmail/triage';

async function setup(mode: 'off' | 'enabled' | 'shadow' = 'enabled') {
  const fixture = await googleFixture();
  await testDb.prepare('INSERT INTO platform_admin(user_id) VALUES(?)').run(fixture.userId);
  await saveConnection(fixture.userId, connectionSettings.parse({ apiKey: 'synthetic-typesafe-key', enabled: true, email: mode, version: (await connectionView()).version }));
  const google = installFakeGoogle();
  let snippet = 'Trecho confidencial sintético';
  google.on('GET', /\/threads\/([a-z0-9]+)$/, (request, match) => {
    assert.equal(request.query.get('format'), 'metadata');
    assert.equal(request.query.get('fields')?.includes('body'), false);
    return respond(200, { id: match[1], messages: [{ id: 'm1', internalDate: '1790160000000', snippet,
      payload: { headers: [{ name: 'Subject', value: 'Assunto privado sintético' }, { name: 'From', value: 'Cliente <client@example.test>' }] } }] });
  });
  return { ...fixture, google, changeSnippet: (value: string) => { snippet = value; } };
}
function answer(request: DecisionRequest, uncertain = false) {
  return { model: request.model, usage: { input_tokens: 50, output_tokens: 0 }, answers: Object.fromEntries(Object.entries(request.questions).map(([name, question]) => {
    if (question.type === 'choice') return [name, { type: 'choice', choice: 'clients', confidence: uncertain ? 0.4 : 0.95,
      probabilities: Object.fromEntries(Object.keys(question.criteria).map(key => [key, key === 'clients' ? 1 : 0])) }];
    if (question.type === 'score') return [name, { type: 'score', score: 2, confidence: 0.95, probabilities: { '0': 0, '1': 0, '2': 1 } }];
    return [name, { type: 'noul', noul: uncertain ? 0.5 : 0.9 }];
  })) };
}

test('mail triage: a reply draft does not hide the last sent alias message and today uses Sao Paulo', async () => {
  const a = await setup();
  a.google.on('GET', /\/threads\/abc$/, () => respond(200, { id: 'abc', messages: [
    { id: 'sent', internalDate: '1790160000000', labelIds: ['SENT'], snippet: 'Pergunta já enviada por mim', payload: { headers: [{ name: 'From', value: 'alias@example.test' }] } },
    { id: 'draft', internalDate: '1790160300000', labelIds: ['DRAFT'], snippet: 'Texto do rascunho' },
  ] }));
  const result = await triageMail(a.context, { threadIds: ['abc'] }, { now: Date.parse('2026-09-24T01:00:00Z'), send: async (_key, request) => {
    const state = request.state as { today: string; emails: { fromSelf: boolean }[] };
    assert.equal(state.today, '2026-09-23'); assert.equal(state.emails[0].fromSelf, true);
    assert.equal(JSON.stringify(state).includes('Texto do rascunho'), false);
    return answer(request);
  } });
  assert.equal(result.items[0].needsReply, false);
});
