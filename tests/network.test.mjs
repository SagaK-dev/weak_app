import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';

const asModule = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const stub = asModule('export default { getItem: async () => null, setItem: async () => {} };');
const settingsSource = await readFile(new URL('../src/lib/settings.ts',import.meta.url),'utf8');
const settingsUrl = asModule(stripTypeScriptTypes(settingsSource,{mode:'transform'}).replace("'@react-native-async-storage/async-storage'",JSON.stringify(stub)));
const llamaSource = await readFile(new URL('../src/lib/llama.ts',import.meta.url),'utf8');
const llamaUrl = asModule(stripTypeScriptTypes(llamaSource,{mode:'transform'}).replace("'./settings'",JSON.stringify(settingsUrl)));
const {isValidServerHost} = await import(settingsUrl);
const {requestPoliteRewrite,fetchWithTimeout} = await import(llamaUrl);

test('invalid IPv4 is not accepted as DNS name',()=>{
  for(const host of ['999.1.2.3','192.168.001.1','1.2.3']) assert.equal(isValidServerHost(host),false);
  assert.equal(isValidServerHost('192.168.1.1'),true);
  assert.equal(isValidServerHost('study-pc.local'),true);
});
test('timeout covers a stalled response body after headers',async(t)=>{
  t.mock.method(globalThis,'fetch',async(_url,{signal})=>new Response(new ReadableStream({
    start(controller){signal.addEventListener('abort',()=>controller.error(new DOMException('aborted','AbortError')),{once:true});}
  })));
  await assert.rejects(fetchWithTimeout('http://127.0.0.1',{},10,'timeout fixture',r=>r.json()),e=>e.code==='timeout');
});
test('malformed and empty completion results are classified',async(t)=>{
  const mock=t.mock.method(globalThis,'fetch',async()=>new Response('null',{status:200}));
  const params={serverHost:'127.0.0.1',serverPort:'8080',inputText:'synthetic'};
  await assert.rejects(requestPoliteRewrite(params),e=>e.code==='invalid_response');
  mock.mock.mockImplementation(async()=>Response.json({content:'assistant:'}));
  await assert.rejects(requestPoliteRewrite(params),e=>e.code==='invalid_response');
  mock.mock.mockImplementation(async()=>Response.json({content:'assistant: hello'}));
  assert.equal(await requestPoliteRewrite(params),'hello');
});
