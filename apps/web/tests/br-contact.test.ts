import assert from 'node:assert/strict';
import test from 'node:test';
import { checkCpfCnpj, checkPhone, cnpjValid, cpfValid, documentMessages, phoneMessage } from '../src/lib/br-contact';
import { checkTyped } from '../src/components/sign/fields';

test('CPF and CNPJ pass by their check digits, masked or digits only, and are kept masked', () => {
  assert.deepEqual(checkCpfCnpj('529.982.247-25'), { ok: true, value: '529.982.247-25' });
  assert.deepEqual(checkCpfCnpj(' 52998224725 '), { ok: true, value: '529.982.247-25' });
  assert.deepEqual(checkCpfCnpj('11.222.333/0001-81'), { ok: true, value: '11.222.333/0001-81' });
  assert.deepEqual(checkCpfCnpj('11222333000181'), { ok: true, value: '11.222.333/0001-81' });
  assert.equal(cpfValid('52998224725'), true); assert.equal(cnpjValid('11222333000181'), true);
});

test('a wrong CPF or CNPJ says what to fix, and a blank one is no document', () => {
  assert.deepEqual(checkCpfCnpj('123'), { ok: false, message: documentMessages.shape });
  assert.deepEqual(checkCpfCnpj('529.982.247-24'), { ok: false, message: documentMessages.cpf });
  assert.deepEqual(checkCpfCnpj('111.111.111-11'), { ok: false, message: documentMessages.cpf });
  assert.deepEqual(checkCpfCnpj('11.222.333/0001-80'), { ok: false, message: documentMessages.cnpj });
  assert.deepEqual(checkCpfCnpj('abc.def.ghi-jk'), { ok: false, message: documentMessages.shape });
  for (const blank of ['', '   ', null, undefined]) assert.deepEqual(checkCpfCnpj(blank), { ok: true, value: null });
});

test('a Brazilian phone needs its area code, takes an optional +55 and is kept in one form', () => {
  assert.deepEqual(checkPhone('(81) 99999-1234'), { ok: true, value: '(81) 99999-1234' });
  assert.deepEqual(checkPhone('81999991234'), { ok: true, value: '(81) 99999-1234' });
  assert.deepEqual(checkPhone('+55 81 99999-1234'), { ok: true, value: '(81) 99999-1234' });
  assert.deepEqual(checkPhone('5581999991234'), { ok: true, value: '(81) 99999-1234' });
  assert.deepEqual(checkPhone('11 3333-4444'), { ok: true, value: '(11) 3333-4444' });
  assert.deepEqual(checkPhone('+55 (11) 3333.4444'), { ok: true, value: '(11) 3333-4444' });
  for (const blank of ['', ' ', null]) assert.deepEqual(checkPhone(blank), { ok: true, value: null });
});

test('letters, a missing area code or an impossible number are refused with the field message', () => {
  for (const wrong of ['abc', '99999-1234', '(01) 99999-1234', '(81) 89999-1234', '(81) 9999-1234', '+1 415 555 0100', '81 99999-12345', '(81) 6999-1234', '81 99999-1234 ramal 2']) {
    assert.deepEqual(checkPhone(wrong), { ok: false, message: phoneMessage }, wrong);
  }
});

test('the signing CPF/CNPJ field keeps answering with the shared checks', () => {
  assert.deepEqual(checkTyped('cpf_cnpj', '52998224725'), { ok: true, value: '529.982.247-25' });
  assert.equal(checkTyped('cpf_cnpj', '529.982.247-24').ok, false);
});
