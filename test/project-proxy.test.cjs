const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { test } = require('node:test');
const { createProjectProxy } = require('../lib/project-proxy.cjs');

test('a stalled project returns an iframe error and can recover on retry', async t => {
  let responsive = false;
  const upstream = http.createServer((req, res) => {
    if (!responsive) return;
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<!doctype html><body><h1>Project is ready</h1></body>');
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  t.after(() => { upstream.closeAllConnections(); upstream.close(); });
  const proxy = createProjectProxy({
    project: { id: 'test', url: 'http://127.0.0.1:' + upstream.address().port },
    parentOrigin: 'http://localhost:47834',
    assetDirectory: path.resolve(__dirname, '../bridge'),
    timeoutMs: 100,
  });
  const { url } = await proxy.start();
  t.after(() => proxy.close());

  const failed = await fetch(url, { headers: { 'Sec-Fetch-Dest': 'iframe' } });
  assert.equal(failed.status, 504);
  assert.match(await failed.text(), /postMessage\(\{"type":"kit-project-error","status":504\}/);

  responsive = true;
  const retry = await fetch(url);
  assert.equal(retry.status, 200);
  const html = await retry.text();
  assert.match(html, /<h1>Project is ready<\/h1>/);
  assert.match(html, /"httpStatus":200/);
  assert.match(html, /preview-bridge\.js/);
});

test('a project asset that stalls after 200 headers returns 504 through the proxy', async t => {
  let stalled = true;
  const upstream = http.createServer((req, res) => {
    res.writeHead(200, {'Content-Type':'text/javascript'});
    res.flushHeaders();
    if (!stalled) res.end('window.projectLoaded = true;');
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  t.after(() => { upstream.closeAllConnections(); upstream.close(); });
  const proxy = createProjectProxy({
    project:{id:'asset-test',url:'http://127.0.0.1:'+upstream.address().port},
    parentOrigin:'http://localhost:47834',
    assetDirectory:path.resolve(__dirname, '../bridge'),
    timeoutMs:150,
  });
  const {url} = await proxy.start();
  t.after(() => proxy.close());

  const asset = new URL('/app.js', url);
  const failed = await fetch(asset, {signal:AbortSignal.timeout(3000)});
  assert.equal(failed.status, 504);
  assert.match(await failed.text(), /stopped responding|did not respond in time/);

  stalled = false;
  const retry = await fetch(asset);
  assert.equal(retry.status, 200);
  assert.equal(await retry.text(), 'window.projectLoaded = true;');
});

test('refreshable project assets retain validators but require revalidation', async t => {
  const upstream = http.createServer((req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/javascript',
      'Cache-Control': req.url === '/private.js' ? 'private, no-store' : 'max-age=3600',
      ETag: '"project-revision"',
    });
    res.end('window.projectLoaded = true;');
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  t.after(() => { upstream.closeAllConnections(); upstream.close(); });

  for (const autoRefresh of [true, false]) {
    const proxy = createProjectProxy({
      project: { id: 'cache-test', url: 'http://127.0.0.1:' + upstream.address().port },
      parentOrigin: 'http://localhost:47834',
      assetDirectory: path.resolve(__dirname, '../bridge'),
      autoRefresh,
    });
    const { url } = await proxy.start();
    t.after(() => proxy.close());

    const entry = new URL('/app.js', url);
    const head = await fetch(entry, { method: 'HEAD' });
    assert.equal(head.headers.get('etag'), '"project-revision"');
    const response = await fetch(entry);
    assert.equal(response.headers.get('cache-control'), autoRefresh ? 'no-cache' : 'max-age=3600');
    await response.text();
    const privateAsset = await fetch(new URL('/private.js', url));
    assert.equal(privateAsset.headers.get('cache-control'), 'private, no-store');
    await privateAsset.text();
  }
});
