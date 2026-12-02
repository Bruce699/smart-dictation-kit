const http=require('node:http'),fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {Store}=require('./lib/store.cjs'),{VoiceSession}=require('./voice-session.cjs');
const {MacScreenshots}=require('./lib/mac-screenshots.cjs');
const DEFAULT_DIRECTORY=path.join(os.homedir(),'.live-annotation');
function createServer({directory=DEFAULT_DIRECTORY,Voice=VoiceSession,voiceAvailable=process.platform==='darwin',webhook=null,webhookToken=null,submit=null,readReply=null,archivedTurns=[],deliveryMode=null,project=null,preview=null,sessionId=null,macScreenshotOptions=process.platform==='darwin'?{}:null}={}){
 const mode=deliveryMode||(submit?'push':webhook?'webhook':'queue'),push=!!(submit||webhook);
 if(submit&&webhook)throw Error('Choose one delivery destination');
 if(webhook){const url=new URL(webhook);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Receiver must be an HTTP(S) URL without embedded credentials');if(url.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw Error('Remote receivers require HTTPS')}
 const token=crypto.randomBytes(32).toString('hex'),store=new Store(directory),sessions=new Map(),acknowledging=new Set();let active=null,delivering=false,claiming=false;
 const macScreenshotWaiters=new Set();
 let macScreenshotRevision=0;
 const screenshots=macScreenshotOptions&&new MacScreenshots(directory,{...macScreenshotOptions,onCapture(){
  macScreenshotRevision++;
  for(const send of macScreenshotWaiters)send();
 }});
 function waitForMacScreenshots(res,after){
  function send(){
   clearTimeout(timer);
   macScreenshotWaiters.delete(send);
   if(!res.destroyed)json(res,200,{revision:macScreenshotRevision,screenshots:screenshots.pending(),error:screenshots.error});
  }
  let timer;
  if(after!==String(macScreenshotRevision))return send();
  macScreenshotWaiters.add(send);
  timer=setTimeout(send,18000);timer.unref();
  res.once('close',()=>{clearTimeout(timer);macScreenshotWaiters.delete(send)});
 }
 let deliveryTime=0;
 async function markDelivered(id,receipt){
  deliveryTime=Math.max(Date.now(),deliveryTime+1);
  await store.update(id,{status:'delivered',deliveredAt:new Date(deliveryTime).toISOString(),...receipt});
  screenshots?.reconcile(store);
 }
 const voice=new Voice(event=>{const s=sessions.get(event.id);if(!s)return;s.events.push({...event,seq:++s.seq});if(s.events.length>2048)s.events.shift();if(event.type==='done'){s.done=true;s.endedAt=Date.now();if(active===s.id)active=null}},directory);
 async function deliver(){
  if(!push||delivering)return;delivering=true;
  try{while(true){
   const state=(await store.list()).find(s=>s.status==='queued');if(!state)break;
   await store.update(state.id,{status:'delivering',attempts:state.attempts+1});
   try{
    let receipt;
    if(submit)receipt=await submit(await store.bundle(state.id));
    else {const response=await fetch(webhook,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','Idempotency-Key':state.id,...(webhookToken?{Authorization:'Bearer '+webhookToken}:{})},body:JSON.stringify(await store.bundle(state.id,{inline:true})),signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error('Receiver returned HTTP '+response.status);
    receipt=await response.json();}
    if(receipt?.submissionId!==state.id||typeof receipt.receiptId!=='string'||!receipt.receiptId)throw Error('Receiver did not acknowledge this submission');
    await markDelivered(state.id,{receiptId:receipt.receiptId,error:null});
   }catch(error){await store.update(state.id,{status:'failed',error:error.message})}
  }}finally{delivering=false}
 }
 let historyRead=null,historyUntil=0,lastHistory;
 async function chatHistory(){
  if(historyRead)return historyRead;
  if(lastHistory && Date.now()<historyUntil)return lastHistory;
  historyRead=(async()=>{
   const states=await store.list();
   const latestId=states.at(-1)?.id;
   const history={prompts:archivedTurns.map(turn=>turn.prompt),replies:archivedTurns.map(turn=>turn.reply),loading:false,error:''};
   for(let state of states){
    const latest=state.id===latestId;
    const prompt=await store.prompt(state.id);
    const description=annotation=>{
     const [,labelType,number]=/^(.*) (\d+)$/.exec(annotation.label)||[];
     return {id:annotation.id,label:annotation.label,labelType,number:Number(number)||undefined};
    };
    const byId=new Map(prompt.annotations.map(annotation=>[annotation.id,annotation]));
    const images=prompt.attachments.map(item=>{
     const annotation=byId.get(item.id)||item;
     const kind=annotation.kind||(annotation.type==='image'?'upload':annotation.type)||'upload';
     const token=annotation.token||(kind==='file'&&item.label.startsWith('File ')?'['+item.label+': '+item.originalName+']':'['+item.label+']');
     return {...description(annotation),name:item.originalName||item.label,submissionId:state.id,kind,token,mediaType:item.mediaType,width:item.width,height:item.height};
    });
    const notes=prompt.annotations.filter(item=>item.type==='quote').map(item=>({
     ...description(item),name:item.label,kind:'note',text:item.text,source:item.source,
    }));
    history.prompts.push({id:state.id,text:prompt.transcript,createdAt:state.createdAt,role:'user',images,notes});
    if(state.status==='failed'){if(latest)history.error=state.error||'Chat delivery failed.';continue}
    if(state.status!=='delivered'){if(latest)history.loading=true;continue}
    if(!state.reply && !state.replyError){
     try {
      const patch=await readReply(state);
      if(patch.reply || patch.replyError || (patch.replyTurnId && patch.replyTurnId!==state.replyTurnId))
       state=await store.update(state.id,patch);
     }catch{if(latest)history.error='Chat connection interrupted. Reconnecting…'}
    }
    if(state.reply)history.replies.push(state.reply);
    else if(latest && state.replyError)history.error=state.replyError;
    else if(latest)history.loading=true;
   }
   lastHistory=history;historyUntil=Date.now()+1000;
   return history;
  })();
  try{return await historyRead}finally{historyRead=null}
 }
 const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','SAMEORIGIN');
  const port=server.address()?.port,hosts=new Set(['localhost:'+port,'127.0.0.1:'+port]);
  if(!hosts.has(req.headers.host))return json(res,403,{error:'Invalid local host'});
  const url=new URL(req.url,'http://'+req.headers.host);
  try{
   if(req.method==='GET'&&!url.pathname.startsWith('/api/')){
    if(req.headers['sec-fetch-site']==='cross-site')return json(res,403,{error:'Open the local link directly'});
    const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
    if(!/^[a-z0-9.-]+$/.test(name))return json(res,404,{error:'Not found'});
    const file=path.join(__dirname,'public',name);if(!fs.existsSync(file)||!fs.statSync(file).isFile())return json(res,404,{error:'Not found'});
    let data=await fsp.readFile(file);if(name==='index.html')data=data.toString().replace('<!--CONFIG-->',`<meta name="study-voice-token" content="${token}"><script>window.serviceConfig=${JSON.stringify({voiceAvailable,mode,project,preview,sessionId,macScreenshotUpdates:!!screenshots}).replace(/</g,'\\u003c')}</script>`);
    res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json'})[path.extname(name)]||'application/octet-stream'});return res.end(data);
   }
   if(req.headers['x-study-token']!==token||(req.headers.origin&&!hosts.has(req.headers.origin.replace(/^http:\/\//,''))))return json(res,403,{error:'Invalid local session'});
   if(req.method==='GET'&&url.pathname==='/api/chat-history'&&readReply)return json(res,200,await chatHistory());
   if(req.method==='GET' && url.pathname==='/api/history-image'){
    const submissionId=url.searchParams.get('submission')||'';
    const prompt=await store.prompt(submissionId);
    const image=prompt.attachments.find(item=>item.id===url.searchParams.get('id') && item.mediaType==='image/png');
    if(!image)return json(res,404,{error:'Image unavailable'});
    const bytes=await fsp.readFile(store.attachmentPath(submissionId,image));
    res.writeHead(200,{'Content-Type':'image/png'});return res.end(bytes);
   }
   if(req.method==='GET'&&url.pathname==='/api/status')return json(res,200,{mode,voiceAvailable,project,sessionId,macScreenshots:screenshots?.pending()||[],macScreenshotError:screenshots?.error,submissions:(await store.list()).map(({requestHash,macImages,...state})=>state)});
   if(screenshots&&req.method==='GET'&&url.pathname==='/api/mac-screenshots/updates'){
    return waitForMacScreenshots(res,url.searchParams.get('after'));
   }
   if(screenshots&&req.method==='GET'&&url.pathname==='/api/mac-screenshot'){
    const bytes=await screenshots.image(url.searchParams.get('id')||'',store);
    if(!bytes)return json(res,404,{error:'Mac screenshot is unavailable'});
    res.writeHead(200,{'Content-Type':'image/png'});return res.end(bytes);
   }
   if(req.method==='GET'&&url.pathname==='/api/voice/events'){
    const s=sessions.get(url.searchParams.get('id'));if(!s)return json(res,404,{error:'Dictation session ended'});s.lastPoll=Date.now();return json(res,200,{events:s.events.filter(e=>e.seq>(Number(url.searchParams.get('after'))||0)),done:s.done});
   }
   if(req.method==='PUT'&&url.pathname==='/api/attachment'){
    await store.stageAttachment(url.searchParams.get('draft'),url.searchParams.get('id'),req);
    return json(res,201,{ok:true});
   }
   if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
   const chunks=[];let bytes=0;for await(const chunk of req){bytes+=chunk.length;if(bytes>48*1024*1024)return json(res,413,{error:'Submission metadata exceeds 48 MB'});chunks.push(chunk)}
   const body=JSON.parse(Buffer.concat(chunks).toString()||'{}');
   if(screenshots&&url.pathname==='/api/mac-screenshots/presented'){
    if(!Array.isArray(body.ids))throw Error('Invalid screenshot list');
    await screenshots.presented(body.ids);return json(res,200,{ok:true});
   }
   if(screenshots&&url.pathname==='/api/mac-screenshots/discard'){
    await screenshots.discard(body.id);return json(res,200,{ok:true});
   }
   if(url.pathname==='/api/submissions'){
    const attachmentBytes=new Map();
    for(const image of Array.isArray(body.images)?body.images:[]){
     if(image?.kind==='mac-screenshot'){
      const bytes=await screenshots?.image(image.id||'',store);
      if(!bytes)throw Error('A Mac screenshot is unavailable. Remove it and capture it again.');
      attachmentBytes.set(image.id,bytes);
     }else if(image?.staged){
      attachmentBytes.set(image.id,await store.stagedAttachment(body.id,image.id));
     }
    }
    const state=await store.save({...body,project},attachmentBytes);
    if(screenshots&&state.macImages?.length)await screenshots.presented(state.macImages.map(image=>image.id)).catch(console.error);
    await store.clearStagedAttachments(state.id).catch(()=>{});
    historyUntil=0;json(res,202,{id:state.id,status:state.status});deliver().catch(console.error);return;
   }
   if(url.pathname==='/api/retry'){
    const state=await store.read(body.id);if(state.status!=='failed')return json(res,409,{error:'Only failed deliveries can be retried'});
    await store.update(body.id,{status:'queued',error:null});json(res,202,{ok:true});deliver().catch(console.error);return;
   }
   if(url.pathname==='/api/claim'){
    if(push||claiming)return json(res,409,{error:'Receiver is busy or webhook delivery is configured'});claiming=true;
    try{const state=(await store.list()).find(s=>s.status==='queued'||s.status==='claimed'&&s.leaseUntil<Date.now()&&!acknowledging.has(s.id));if(!state)return json(res,200,{submission:null});
     const claimToken=crypto.randomBytes(24).toString('hex');await store.update(state.id,{status:'claimed',claimToken,leaseUntil:Date.now()+300000});return json(res,200,{submission:await store.bundle(state.id),claimToken});
    }finally{claiming=false}
   }
   if(url.pathname==='/api/ack'){
    if(acknowledging.has(body.id))return json(res,409,{error:'Delivery is already being acknowledged'});
    acknowledging.add(body.id);
    try{
     const state=await store.read(body.id);if(state.status!=='claimed'||state.claimToken!==body.claimToken)return json(res,409,{error:'Invalid delivery claim'});
     if(typeof body.receiptId!=='string'||!body.receiptId.trim())throw Error('A receiver receipt is required');
     await markDelivered(body.id,{receiptId:body.receiptId,claimToken:null});return json(res,200,{ok:true});
    }finally{acknowledging.delete(body.id)}
   }
   if(url.pathname==='/api/voice/start'){
    if(!voiceAvailable)return json(res,501,{error:'Local dictation currently requires macOS'});
    if(active||voice.child)return json(res,409,{error:'Finish the current dictation first'});
    if(!/^[0-9a-f-]{36}$/.test(body.id||'')||sessions.has(body.id))throw Error('Invalid dictation session');
    const s={id:body.id,events:[],seq:0,done:false,lastPoll:Date.now()};sessions.set(s.id,s);active=s.id;
    try{voice.start(body)}catch(e){sessions.delete(s.id);active=null;throw e}return json(res,200,{id:s.id});
   }
   if(url.pathname==='/api/voice/stop'){voice.stop(body.id,body.cancel===true);return json(res,200,{ok:true})}
   return json(res,404,{error:'Not found'});
  }catch(error){if(!res.headersSent)json(res,400,{error:error.message})}
 });
 const watchdog=setInterval(()=>{const now=Date.now();for(const [id,s]of sessions){if(!s.done&&now-s.lastPoll>6000){voice.stop(id,true);s.events.push({id,type:'done',seq:++s.seq});s.done=true;s.endedAt=now;if(active===id)active=null}if(s.done&&now-s.endedAt>600000)sessions.delete(id)}},1000);watchdog.unref();
 server.on('close',()=>{clearInterval(watchdog);screenshots?.close();voice.close()});
 return {server,store,voice,token,async ready(){
  for(const state of await store.list()){
   if(state.deliveredAt)deliveryTime=Math.max(deliveryTime,Date.parse(state.deliveredAt));
   if(state.status==='delivering')await store.update(state.id,{status:'failed',error:'Service restarted during delivery; check receiver before retrying'});
  }
  await screenshots?.start();
  screenshots?.reconcile(store);
  await deliver();
 }};
}
module.exports={createServer,DEFAULT_DIRECTORY};
