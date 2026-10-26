import assert from 'node:assert/strict';
import test from 'node:test';
import { routeLabsHost } from '../src/lib/labs-host';

const route = (url: string) => routeLabsHost(new Request(url));

test('labs host: the main site and local hosts are left alone', () => {
  for (const url of ['https://lume.software/', 'https://lume.software/sign-in', 'http://localhost:3000/labs']) assert.equal(route(url), null);
});
