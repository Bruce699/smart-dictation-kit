const assert = require('node:assert/strict');
const http = require('node:http');
const {test} = require('node:test');
const {inspectProject} = require('../lib/project-doctor.cjs');

test('doctor validates entry bodies and reports exactly which 200 response stalled', async t => {
  const requests = [];
  const server = http.createServer((req,res) => {
    requests.push(req.url);
    if (req.url === '/') {
      res.writeHead(302,{Location:'/dist/'});
      res.end();
    } else if (req.url === '/dist/') {
      res.end(`<!DOCTYPE html><head>
        <link rel="stylesheet" href="style.css">
        <!-- <link rel="stylesheet" href="not-an-entry.css"> -->
        <script type="application/json" src="data-tag.js"></script></head>
        <script src="app.js"></script>
        <script src="https://example.invalid/library.js"></script>`);
    } else if (req.url === '/dist/app.js') {
      res.writeHead(200,{'Content-Type':'text/javascript'});
      res.flushHeaders();
    } else {
      res.end('ok');
    }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => {server.closeAllConnections();server.close();});

  const url = 'http://127.0.0.1:'+server.address().port;
  const result = await inspectProject(url,{extraPaths:['data.json'],timeoutMs:400});
  assert.equal(result.page.path,'/dist/');
  assert.deepEqual(result.assets,[
    {path:'/dist/data.json',bytes:2},
    {path:'/dist/style.css',bytes:2},
    {path:'/dist/app.js',error:'timed out after HTTP 200 headers, before any body bytes'},
  ]);
  assert.equal(requests.length,5);
});
