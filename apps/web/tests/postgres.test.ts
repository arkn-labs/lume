import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pool } from 'pg';
import { createPostgresPool } from '../src/lib/db/postgres';
import { closePoolWithResponse } from '../src/lib/db/request';

test('live idle connection failures are reported, while closed request sockets stay quiet', async t => {
  const reported = t.mock.method(console, 'error', () => {});
  const pool = createPostgresPool('postgresql://localhost/unused');
  pool.emit('error', new Error('connection lost'));
  assert.equal(reported.mock.callCount(), 1);
  await pool.end();
  pool.emit('error', new Error('Network connection lost.'));
  assert.equal(reported.mock.callCount(), 1);
});

test('request pool remains open through streaming and closes on completion or cancellation', async () => {
  for(const cancel of [false,true]) {
    let closed=0;
    const pending:Promise<unknown>[]=[];
    const pool={end:async()=>{closed++;}} as unknown as Pool;
    let controller!:ReadableStreamDefaultController<Uint8Array>;
    const body=new ReadableStream<Uint8Array>({start(value){controller=value;}});
    const response=closePoolWithResponse(new Response(body),pool,promise=>{pending.push(promise);});
    controller.enqueue(new TextEncoder().encode('primeiro'));
    const reader=response.body!.getReader();
    assert.equal(new TextDecoder().decode((await reader.read()).value),'primeiro');
    assert.equal(closed,0);
    if(cancel) await reader.cancel();
    else {controller.close();assert.equal((await reader.read()).done,true);}
    await Promise.all(pending);
    assert.equal(closed,1);
  }
});
