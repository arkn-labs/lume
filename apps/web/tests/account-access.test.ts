import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accessErrorMessage, accessIntro, emailChangeOutcome, emailChangeProblem, passwordChangeProblem } from '@k5/contracts/account-access';

test('Acesso says a new e-mail waits for its link only where the change is confirmed', () => {
  assert.match(accessIntro(true), /um novo e-mail só vale depois de confirmado\.$/);
  assert.equal(accessIntro(false), 'O e-mail e a senha que você usa para entrar. As duas mudanças pedem a senha atual.');
});

test('a wrong current password reads as such, and an unknown refusal keeps the form’s own words', () => {
  assert.equal(accessErrorMessage({ status: 400, code: 'INVALID_PASSWORD' }, 'x'), 'Senha atual incorreta.');
  assert.equal(accessErrorMessage({ status: 429 }, 'x'), 'Muitas tentativas seguidas. Aguarde um minuto.');
  assert.equal(accessErrorMessage({ status: 400, code: 'OUTRO' }, 'Não foi possível alterar a senha.'), 'Não foi possível alterar a senha.');
});

test('the forms ask for a valid new address, the current password, and a confirmed new password', () => {
  assert.equal(emailChangeProblem({ newEmail: 'nao-e-email', currentEmail: 'ana@example.test', password: 'x' }), 'Informe um e-mail válido.');
  assert.equal(emailChangeProblem({ newEmail: ' ANA@example.test ', currentEmail: 'ana@example.test', password: 'x' }), 'Este já é o seu e-mail.');
  assert.equal(emailChangeProblem({ newEmail: 'nova@example.test', currentEmail: 'ana@example.test', password: '' }), 'Informe sua senha atual.');
  assert.equal(emailChangeProblem({ newEmail: 'nova@example.test', currentEmail: 'ana@example.test', password: 'x' }), null);
  assert.equal(passwordChangeProblem({ current: '', next: 'Nova-senha-2026!', confirm: 'Nova-senha-2026!' }), 'Informe sua senha atual.');
  assert.equal(passwordChangeProblem({ current: 'atual', next: 'curta', confirm: 'curta' }), 'A nova senha precisa ter pelo menos 8 caracteres.');
  assert.equal(passwordChangeProblem({ current: 'atual', next: 'Nova-senha-2026!', confirm: 'Outra-senha-2026!' }), 'A confirmação não é igual à nova senha.');
  assert.equal(passwordChangeProblem({ current: 'atual', next: 'Nova-senha-2026!', confirm: 'Nova-senha-2026!' }), null);
});

test('the address read after the request tells a change, a pending confirmation and a taken address apart', () => {
  const base = { requested: 'nova@example.test', previous: 'ana@example.test' };
  assert.equal(emailChangeOutcome({ ...base, now: 'Nova@example.test', confirmation: false }).state, 'changed');
  assert.equal(emailChangeOutcome({ ...base, now: 'ana@example.test', confirmation: false }).state, 'taken');
  const pending = emailChangeOutcome({ ...base, now: 'ana@example.test', confirmation: true });
  assert.equal(pending.state, 'pending');
  assert.match(pending.message, /muda quando o link for aberto; até lá, continue entrando com ana@example\.test\./);
});
