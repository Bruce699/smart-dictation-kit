// A separate origin keeps project scripts away from the sidebar's service credential and draft store.
const http=require('node:http'),https=require('node:https'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const PREFIX='/__live_annotation__/';
const assets=new Set(['html2canvas.min.js','preview-bridge.js']);
function inject(html,config){
 const encoded=JSON.stringify(config).replace(/</g,'\\u003c');
 const listener=`<script>window.liveAnnotationProject=${encoded}</script><script src="${PREFIX}preview-bridge.js"></script>`;
 const renderer=`<script src="${PREFIX}html2canvas.min.js"></script>`;
 html=html.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?Content-Security-Policy[\s\S]*?>/gi,'');
 if(/<head\b[^>]*>/i.test(html))html=html.replace(/<head\b[^>]*>/i,head=>head+listener);
 else return insertInBody(html,listener+renderer);
 return insertInBody(html,renderer);
}
function insertInBody(html,markup){
 return /<\/body\s*>/i.test(html)?html.replace(/<\/body\s*>/i,()=>markup+'</body>'):html+markup;
}
function createProjectProxy({project,parentOrigin,assetDirectory,timeoutMs=8000,autoRefresh=true}){
 const target=new URL(project.url);if(!['http:','https:'].includes(target.protocol)||!['localhost','127.0.0.1','[::1]'].includes(target.hostname)||target.username||target.password)throw Error('Only local project URLs can be wrapped');
 const transport=target.protocol==='https:'?https:http,sockets=new Set();
 let origin;
 const server=http.createServer((req,res)=>{
  if(req.headers.host!==new URL(origin).host){res.writeHead(403);res.end('Invalid preview host');return}
  const requested=new URL(req.url,origin);
  if(requested.pathname.startsWith(PREFIX)){
   const name=requested.pathname.slice(PREFIX.length);if(!assets.has(name)){res.writeHead(404);res.end();return}
   res.writeHead(200,{'Content-Type':name.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});fs.createReadStream(path.join(assetDirectory,name)).pipe(res);return;
  }
  const headers={...req.headers,host:target.host,'accept-encoding':'identity'};delete headers['x-study-token'];delete headers['content-length'];
  if(headers.origin===origin)headers.origin=target.origin;
  if(headers.referer?.startsWith(origin+'/'))headers.referer=target.origin+headers.referer.slice(origin.length);
  function failure(status, message) {
   if (res.destroyed || res.writableEnded) return;
   if (res.headersSent) { res.destroy(); return; }
   if (req.headers['sec-fetch-dest'] === 'iframe') {
    const notice = JSON.stringify({ type: 'kit-project-error', status }).replace(/</g, '\\u003c');
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><title>Project preview unavailable</title><p>${message}</p><script>parent.postMessage(${notice},${JSON.stringify(parentOrigin)})</script>`);
   } else {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(message);
   }
  }
  let timedOut=false;
  const upstream=transport.request({hostname:target.hostname.replace(/^\[|\]$/g,''),port:target.port||undefined,path:requested.pathname+requested.search,method:req.method,headers},response=>{
   const outgoing={...response.headers};delete outgoing['x-frame-options'];delete outgoing['content-security-policy'];delete outgoing['content-security-policy-report-only'];
   if(outgoing.location){const redirect=new URL(outgoing.location,target.origin);if(redirect.origin===target.origin)outgoing.location=origin+redirect.pathname+redirect.search+redirect.hash}
   // Do not let a preview register a service worker that hides the overlay on subsequent visits.
   if(req.headers['sec-fetch-dest']==='serviceworker'){clearTimeout(deadline);response.resume();res.writeHead(403);res.end('Service workers are disabled in the annotation preview');return}
   if((response.headers['content-type']||'').includes('text/html')&&req.method!=='HEAD'){
    const chunks=[];let length=0;response.on('data',chunk=>{length+=chunk.length;if(length>16*1024*1024){upstream.destroy(Error('Preview HTML exceeds 16 MB'));return}chunks.push(chunk)});
    response.on('aborted',()=>{clearTimeout(deadline);failure(timedOut?504:502,'The local project stopped responding.');});
    response.on('end',()=>{clearTimeout(deadline);try{
     let body=Buffer.concat(chunks);const encoding=response.headers['content-encoding'];if(encoding==='gzip')body=zlib.gunzipSync(body);else if(encoding==='br')body=zlib.brotliDecompressSync(body);else if(encoding==='deflate')body=zlib.inflateSync(body);
     const html=inject(body.toString('utf8'),{parentOrigin,sourceOrigin:target.origin,projectId:project.id,httpStatus:response.statusCode,autoRefresh});
     for(const key of ['content-length','content-encoding','etag','last-modified'])delete outgoing[key];outgoing['cache-control']='no-store';res.writeHead(response.statusCode,outgoing);res.end(html);
    }catch{failure(502,'Could not prepare the project preview.')}});
   }else{
    const type=response.headers['content-type']||'';
    const entryAsset=['script','style'].includes(req.headers['sec-fetch-dest']) ||
      /(?:javascript|ecmascript|\/css\b|\/json\b|\+json\b)/i.test(type);
    if (autoRefresh && entryAsset && (outgoing.etag || outgoing['last-modified']) &&
        !/(?:^|,)\s*no-store\b/i.test(outgoing['cache-control'] || '')) {
     outgoing['cache-control'] = 'no-cache';
    }
    if (req.method==='GET' && entryAsset) {
     // Delay forwarding the headers until the body starts. An upstream 200
     // with a stalled file can then still become an explicit 504.
     const writeHeaders=()=>{if(!res.headersSent&&!res.destroyed)res.writeHead(response.statusCode,outgoing)};
     deadline.refresh();
     response.on('data',()=>{writeHeaders();deadline.refresh()});
     response.on('end',()=>{clearTimeout(deadline);writeHeaders()});
     response.on('aborted',()=>{clearTimeout(deadline);failure(timedOut?504:502,'The local project asset stopped responding.')});
    }else{
     clearTimeout(deadline);
     res.writeHead(response.statusCode,outgoing);
    }
    response.pipe(res);
   }
  });
  const deadline=setTimeout(()=>{
   timedOut=true;
   upstream.destroy(Error('Local project timed out'));
  },timeoutMs);
  upstream.on('error',()=>{
   clearTimeout(deadline);
   if (timedOut) failure(504,'The local project did not respond in time.');
   else failure(502,'The local project is unavailable. Check its dev server.');
  });
  res.on('close',()=>{clearTimeout(deadline);if(!res.writableEnded)upstream.destroy();});
  req.pipe(upstream);
 });
 server.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket))});
 server.on('upgrade',(req,socket,head)=>{
  if(req.headers.host!==new URL(origin).host){socket.destroy();return}
  const headers={...req.headers,host:target.host};if(headers.origin===origin)headers.origin=target.origin;
  const upstream=transport.request({hostname:target.hostname.replace(/^\[|\]$/g,''),port:target.port||undefined,path:req.url,headers});
  upstream.on('upgrade',(response,remote,remoteHead)=>{socket.write('HTTP/1.1 101 Switching Protocols\r\n'+Object.entries(response.headers).map(([k,v])=>k+': '+v).join('\r\n')+'\r\n\r\n');if(head.length)remote.write(head);if(remoteHead.length)socket.write(remoteHead);remote.pipe(socket).pipe(remote);socket.on('close',()=>remote.destroy());remote.on('error',()=>socket.destroy())});
  upstream.on('response',()=>socket.destroy());upstream.on('error',()=>socket.destroy());socket.on('error',()=>upstream.destroy());upstream.end();
 });
 return {server,async start(port=0){await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve)});origin='http://localhost:'+server.address().port;return {origin,url:origin+target.pathname+target.search+target.hash}},close(){for(const socket of sockets)socket.destroy();server.close()}};
}
module.exports={createProjectProxy,inject};
