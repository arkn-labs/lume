import assert from 'node:assert/strict';
import test from 'node:test';
import { routeLabsHost } from '../src/lib/labs-host';

const route = (url: string) => routeLabsHost(new Request(url));

test('labs host: its root serves the /labs page', () => {
  const served = route('https://labs.lume.software/?ref=x');
  assert.ok(served instanceof Request);
  assert.equal(served.url, 'https://labs.lume.software/labs?ref=x');
});

test('labs host: other paths go to the main site, and /labs to the labs root', () => {
  for (const [from, to] of [
    ['https://labs.lume.software/sign-in?next=%2Fapp', 'https://lume.software/sign-in?next=%2Fapp'],
    ['https://labs.lume.software/api/auth/session', 'https://lume.software/api/auth/session'],
    ['https://labs.lume.software/labs', 'https://labs.lume.software/'],
    ['https://lume.software/labs', 'https://labs.lume.software/'],
  ]) {
    const response = route(from);
    assert.ok(response instanceof Response, from);
    assert.equal(response.status, 308);
    assert.equal(response.headers.get('location'), to);
  }
});

test('labs host: the main site and local hosts are left alone', () => {
  for (const url of ['https://lume.software/', 'https://lume.software/sign-in', 'http://localhost:3000/labs']) assert.equal(route(url), null);
});
