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
