import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { type ProcessorBindings } from '../src/workers/processor-bindings';

test('SDK proxy routes private storage for both processor classes without DNS',async t=>{
  const shim='export class WorkerEntrypoint {} export class DurableObject extends WorkerEntrypoint {}';
  const hooks=registerHooks({resolve(specifier,context,next){
    return specifier==='cloudflare:workers' ? {url:`data:text/javascript,${encodeURIComponent(shim)}`,shortCircuit:true} : next(specifier,context);
  }});
  try {
    const {ContainerProxy,LumeProcessor}=await import('../src/workers/processors');
    t.mock.method(globalThis,'fetch',async()=>{throw new Error('O endereço privado não deve sair para DNS ou internet.');});
    const objects=new Map<string,Uint8Array>();
    const env:ProcessorBindings={
      VAULT:{async put(key,stream){objects.set(key,new Uint8Array(await new Response(stream).arrayBuffer()));},
        async get(key){const bytes=objects.get(key);return bytes ? {body:new Response(new Uint8Array(bytes)).body!} : null;},
        async delete(key){objects.delete(key);}},
      KNOWLEDGE:{async upsert(){},async query(){return {matches:[]};},async deleteByIds(){}},
    };
    for(const processor of [LumeProcessor]) {
      const ctx={props:{className:processor.name,containerId:'fixture',enableInternet:true},waitUntil(){},passThroughOnException(){},exports:{}};
      const proxy=new ContainerProxy();
      Object.assign(proxy,{ctx,env});
      const key=`${randomUUID()}/${randomUUID()}/${randomUUID()}.gz`;
      const url=`http://k5-bindings/objects/${encodeURIComponent(key)}`;
      const bytes=Uint8Array.from([0,255,128]);
      assert.equal((await proxy.fetch(new Request(url,{method:'PUT',body:bytes}))).status,204);
      assert.deepEqual(new Uint8Array(await (await proxy.fetch(new Request(url))).arrayBuffer()),bytes);
      assert.equal((await proxy.fetch(new Request(url,{method:'DELETE'}))).status,204);
    }
  }finally{hooks.deregister();}
});
