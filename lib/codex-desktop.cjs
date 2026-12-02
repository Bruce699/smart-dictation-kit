// Connect through the installed desktop MCP server; no app binaries or private credentials are bundled.
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process'),{createInterface}=require('node:readline');
function connectionError(error){
 if(/Codex app tools pipe closed|Codex desktop connection closed/.test(error.message))error.message='Codex desktop connection closed. Restart the sidebar from the current Codex chat using its CODEX_MCP_NODE_PATH runtime.';
 return error;
}
function resultObjects(result){
 const objects=[];if(result?.structuredContent&&typeof result.structuredContent==='object')objects.push(result.structuredContent);
 for(const item of result?.content||[])if(item.type==='text'){try{const value=JSON.parse(item.text);if(value&&typeof value==='object')objects.push(value)}catch{}}
 return objects;
}
function destinationId(value){return value.threadId||value.thread?.id}
function findToolsServer(explicit,env=process.env){
 const selected=explicit||env.LIVE_ANNOTATION_CODEX_TOOLS_SERVER;
 if(selected){if(!fs.existsSync(selected))throw Error('Codex tools server does not exist');return path.resolve(selected)}
 const root=path.join(env.CODEX_HOME||path.join(os.homedir(),'.codex'),'plugins/cache/openai-bundled/codex-app-tools');
 let versions=[];try{versions=fs.readdirSync(root).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}))}catch{}
 const file=versions.map(v=>path.join(root,v,'server.mjs')).find(p=>fs.existsSync(p));
 if(!file)throw Error('Codex desktop tools are unavailable. Provide --codex-tools-server or connect a --receiver.');return file;
}
class McpClient{
 constructor(file,{env=process.env,timeout=20000}={}){this.file=file;this.env=env;this.timeout=timeout;this.pending=new Map();this.nextId=0;this.child=null;this.connecting=null}
 async connect(){
  if(this.connecting)return this.connecting;
  this.connecting=(async()=>{
   const child=this.child=spawn(this.env.CODEX_MCP_NODE_PATH||process.execPath,[this.file],{env:this.env,stdio:['pipe','pipe','pipe']});
   // Drain logs without exposing transcripts or desktop credentials.
   child.stderr.resume();
   const fail=error=>{if(this.child!==child)return;for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(error)}this.pending.clear();this.connecting=null;if(this.child===child)this.child=null};
   child.on('error',fail);child.on('exit',()=>fail(Error('Codex desktop connection closed')));child.stdin.on('error',()=>{});
   createInterface({input:child.stdout}).on('line',line=>{let value;try{value=JSON.parse(line)}catch{return}const p=this.pending.get(value.id);if(!p)return;this.pending.delete(value.id);clearTimeout(p.timer);value.error?p.reject(connectionError(Error(value.error.message))):p.resolve(value.result)});
   await this.request('initialize',{protocolVersion:'2024-11-05',clientInfo:{name:'live-annotation',version:require('../package.json').version},capabilities:{}});
   this.notify('notifications/initialized');
  })();
  try{await this.connecting}catch(error){this.close();throw connectionError(error)}
 }
 notify(method,params){this.child?.stdin.write(JSON.stringify({jsonrpc:'2.0',method,...(params?{params}:{})})+'\n')}
 request(method,params){return new Promise((resolve,reject)=>{
  const id=++this.nextId,child=this.child;
  if(!child||child.stdin.destroyed||!child.stdin.writable){const error=Error('Codex desktop is disconnected');error.notSent=true;return reject(error)}
  const fail=error=>{const pending=this.pending.get(id);if(!pending)return;this.pending.delete(id);clearTimeout(pending.timer);reject(connectionError(error))};
  const timer=setTimeout(()=>fail(Error('Codex acknowledgment timed out; check the destination before retrying.')),this.timeout);this.pending.set(id,{resolve,reject,timer});
  try{child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n',error=>{if(error)fail(error)})}catch(error){error.notSent=true;fail(error)}
 })}
 async call(name,args,threadId){
  try{await this.connect()}catch(error){error.notSent=true;throw error}
  const result=await this.request('tools/call',{name,arguments:args,_meta:{'openai/threadId':threadId}});
  if(result?.isError)throw connectionError(Error(result.content?.filter(c=>c.type==='text').map(c=>c.text).join('\n')||'Codex rejected delivery'));return result;
 }
 close(){this.child?.kill();this.child=null;this.connecting=null;for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(Error('Codex desktop connection closed'))}this.pending.clear()}
}
function promptMessage(bundle){
 const {schemaVersion,id,project,annotations=[]}=bundle.prompt;
 let {transcript}=bundle.prompt;
 const quotes=[];
 for(const {type,label,text} of annotations){
  if(type!=='quote')continue;
  transcript=transcript.replaceAll('['+label+': '+text+']','['+label+']');
  quotes.push({label,text});
 }
 const byAttachment=new Map(annotations.map(annotation=>[annotation.attachmentId,annotation]));
 const attachments=bundle.attachments.map(({id,label,absolutePath,originalName})=>{
  const annotation=byAttachment.get(id);
  return {label,absolutePath,originalName,kind:annotation?.kind||annotation?.type,context:annotation?.context};
 });
 // The submission ID in this envelope lets the sidebar match the reply.
 const prompt={schemaVersion,id,transcript,projectUrl:project?.url};
 return 'Submitted from Live Annotation Voice Mode. Follow the user’s transcript. Open attached files as needed.\n\n'+
  JSON.stringify({prompt,...(quotes.length&&{quotes}),...(attachments.length&&{attachments})});
}
function createCodexDesktop({threadId=process.env.CODEX_THREAD_ID,callerThreadId=process.env.CODEX_THREAD_ID,serverFile,directory,env=process.env,client}={}){
 if(!threadId||!callerThreadId)throw Error('A real Codex destination and launching task ID are required');
 if(!client&&!env.CODEX_APP_TOOLS_PIPE_PATH)throw Error('Start this service from Codex desktop to connect its chat tools');
 const mcp=client||new McpClient(findToolsServer(serverFile,env),{env});let sendTool,readTool,preflight;
 async function ready(){
  if(!preflight)preflight=(async()=>{
   await mcp.connect();const catalog=await mcp.request('tools/list',{});
   const find=name=>catalog.tools?.find(t=>t.name===name||t.name.endsWith('__'+name))?.name;
   const send=find('send_message_to_thread'),read=find('read_thread');
   if(!send||!read)throw Error('This Codex desktop version does not expose chat delivery tools');
   const result=await mcp.call(read,{threadId,turnLimit:1,includeOutputs:false},callerThreadId);
   if(!resultObjects(result).some(value=>destinationId(value)===threadId))throw Error('Codex could not verify the destination task. Restart the sidebar from the intended chat.');
   sendTool=send;readTool=read;
  })();
  try{await preflight}catch(error){preflight=null;sendTool=null;throw connectionError(error)}
 }
 async function submit(bundle){
  if(!sendTool)await ready();
  const id=bundle.prompt.id;
  if(!/^[0-9a-f-]{36}$/i.test(id))throw Error('Invalid submission ID');
  const dir=path.join(directory,'codex-receipts',id),file=path.join(dir,'receipt.json');
  await fsp.mkdir(path.dirname(dir),{recursive:true,mode:0o700});
  try{await fsp.mkdir(dir,{mode:0o700})}catch(error){if(error.code!=='EEXIST')throw error;try{const receipt=JSON.parse(await fsp.readFile(file,'utf8'));if(receipt.threadId!==threadId)throw Error('Destination changed');return receipt}catch{throw Error('Delivery is uncertain or the destination changed. Check the destination task before retrying; this prompt will not be sent twice.')}}
  // Persist intent BEFORE calling the host: a crash after acceptance must not cause a duplicate.
  await fsp.writeFile(path.join(dir,'intent.json'),JSON.stringify({threadId,submissionId:id}),{mode:0o600});
  let result;
  try{result=await mcp.call(sendTool,{threadId,prompt:promptMessage(bundle)},callerThreadId)}catch(error){
   // Only a proven failure before sending is safe to retry. A lost response can mean acceptance.
   if(error.notSent===true)await fsp.rm(dir,{recursive:true,force:true});
   throw connectionError(error);
  }
  const acknowledged=resultObjects(result).find(value=>destinationId(value)===threadId&&!value.error&&value.success!==false&&!['failed','error','rejected','cancelled','canceled'].includes(value.status));
  if(!acknowledged)throw Error('Codex did not acknowledge the destination task; check it before retrying.');
  const receipt={threadId,submissionId:id,receiptId:acknowledged.receiptId||acknowledged.messageId||acknowledged.turnId||'codex:'+threadId+':'+id};
  await fsp.writeFile(file+'.tmp',JSON.stringify({...receipt,acknowledgment:result}),{mode:0o600});await fsp.rename(file+'.tmp',file);return receipt;
 }
 // Only a delegation carrying this submission ID can associate a turn with its reply.
 async function readReply(state){
  await ready();
  const read=async options=>{
   const result=await mcp.call(readTool,{threadId,...options},callerThreadId);
   return resultObjects(result)[0]||{};
  };
  const submitted=Date.parse(state.createdAt)/1000;
  let cursor;
  do{
   const page=await read({turnLimit:10,itemLimit:3,maxOutputCharsPerItem:20000,includeOutputs:false,...(cursor?{cursor}:{})});
   if(destinationId(page)!==threadId)throw Error('Chat destination changed');
   for(const turn of page.turns||[]){
    if(turn.completedAt && turn.completedAt<submitted-2)return {};
    if(state.replyTurnId && state.replyTurnId!==turn.id)continue;
    let items=turn.items||[],next=turn.nextItemCursor;
    let matched=state.replyTurnId===turn.id,final;
    // Command output stays out of ordinary polling. Fetch the summary again only
    // when the delegation itself sits on that summary and needs its payload.
    if(!matched && items.some(item=>item.type==='functionCallOutput' && item.name==='send_message_to_thread')){
     const full=await read({turnLimit:10,itemLimit:3,maxOutputCharsPerItem:20000,includeOutputs:true,...(cursor?{cursor}:{})});
     items=full.turns?.find(t=>t.id===turn.id)?.items||items;
    }
    for(;;){
     final??=items.findLast(item=>item.type==='agentMessage' && item.phase==='final_answer' && item.text);
     matched||=items.some(item=>{
      if(item.type!=='functionCallOutput'||item.name!=='send_message_to_thread'||item.namespace!=='codex_app')return false;
      const output=item.output?.text??item.output;
      return typeof output==='string' && output.includes('<codex_delegation>') && output.includes('Submitted from Live Annotation Voice Mode.') && new RegExp('"prompt"\\s*:\\s*\\{\\s*"schemaVersion"\\s*:\\s*"live-annotation/v1"\\s*,\\s*"id"\\s*:\\s*"'+state.id+'"').test(output);
     });
     if(matched && (final || turn.status==='inProgress'))break;
     if(!next)break;
     const older=await read({itemCursor:next,itemLimit:50,maxOutputCharsPerItem:20000,includeOutputs:true});
     items=older.items||[];next=older.nextItemCursor;
    }
    if(!matched)continue;
    if(final && turn.status!=='inProgress')return {replyTurnId:turn.id,reply:{id:final.id,submissionId:state.id,text:final.text,createdAt:new Date((turn.completedAt||turn.startedAt)*1000).toISOString()}};
    if(turn.status!=='inProgress')return {replyTurnId:turn.id,replyError:'This chat turn ended without a reply.'};
    return {replyTurnId:turn.id};
   }
   cursor=page.page?.nextCursor;
  }while(cursor);
  return {};
 }
 return {ready,submit,readReply,close:()=>mcp.close(),threadId};
}
module.exports={McpClient,findToolsServer,createCodexDesktop,promptMessage};
