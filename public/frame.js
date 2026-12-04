(()=>{
const sendFromComposer = detail => window.dispatchEvent(new CustomEvent('voice-demo-from-composer', { detail }));
const model=window.studyModel,$=s=>document.querySelector(s),input=$('#chat-input'),mirror=window.workspaceMirror;
const inputViewport=$('#composer-input-viewport');
document.body.className='demo-view chat-visible scene-shell';document.body.dataset.layout=model.layout;
$('#chat-panel').hidden=false;
$('#chat-older').hidden=true;$('#chat-activity').textContent='';$('#chat-open-codex').remove();
$('#chat-transcript').replaceChildren();
model.messages=Array.isArray(model.messages)?model.messages:[];
model.images=Array.isArray(model.images)?model.images:[];model.notes=Array.isArray(model.notes)?model.notes:[];const pendingCaptures=new Set(),imageData=new Map();let expandedComposer;
// Captures stay out of the draft while recording; Finish inserts the complete indexed transcript.
model.text=String(model.text||'');
if(!model.text.trim())model.text='';
const attachments=()=>[...model.images,...model.notes].sort((a,b)=>(a.addedAt||0)-(b.addedAt||0));
const {reference,label,attachmentType,labelPrefix,isLink}=AnnotationModel;
const lastAttachmentNumber=new Map();
function numberAttachment(item){
 const type=attachmentType(item);
 const messages=[...(chatHistory?.prompts||[]),...model.messages];
 const existing=[...attachments(),...messages.flatMap(message=>[...(message.images||[]),...(message.notes||[])])];
 const number=1+Math.max(lastAttachmentNumber.get(type)||0,...existing.filter(previous=>labelPrefix(previous)===type).map(previous=>previous.number||0));
 lastAttachmentNumber.set(type,number);
 return {...item,labelType:type,number};
}
function transcriptDraft(text=input.value,trim=true){
 let result='',last=0;
 for(const item of attachments().filter(item=>!text.includes(reference(item))).sort((a,b)=>(a.offset??text.length)-(b.offset??text.length))){
  const at=Math.max(last,Math.min(text.length,item.offset??text.length));result+=text.slice(last,at);
  result+=(result&&!/\s$/.test(result)?' ':'')+reference(item)+(at<text.length&&!/^\s/.test(text.slice(at))?' ':'');last=at;
 }
 result+=text.slice(last);
 return trim?result.trim():result;
}
const tooltip=document.createElement('div');tooltip.id='study-attachment-tooltip';tooltip.setAttribute('role','tooltip');tooltip.hidden=true;document.body.append(tooltip);
function hideTooltip(){tooltip.hidden=true}
function bindTooltip(el,label){
 const show=()=>{tooltip.textContent=label;tooltip.hidden=false;const r=el.getBoundingClientRect(),w=tooltip.offsetWidth;tooltip.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+(r.width-w)/2))+'px';tooltip.style.top=Math.max(8,r.top-tooltip.offsetHeight-8)+'px'};
 el.addEventListener('mouseenter',show);el.addEventListener('mouseleave',hideTooltip);el.addEventListener('focus',show);el.addEventListener('blur',hideTooltip);
}
const fileIcons = [
 ['file-pdf', /^(application\/pdf$)|\.pdf$/],
 ['file-csv', /csv$|tsv$|tab-separated-values$/],
 ['table', /spreadsheet|excel|\.(xlsx?|ods|numbers)$/],
 ['presentation-chart', /presentation|powerpoint|\.(pptx?|odp|key)$/],
 ['file-doc', /wordprocessing|msword|opendocument.text|\.(docx?|odt|pages|rtf)$/],
 ['file-zip', /zip|compressed|archive|\.(tar|tgz|gz|bz2|xz|rar|7z)$/],
 ['file-audio', /^audio\/|\.(wav|mp3|flac|ogg|m4a|aiff)$/],
 ['file-video', /^video\/|\.(mp4|m4v|mov|webm|mkv|avi)$/],
 ['file-image', /^image\/|\.(png|jpe?g|gif|webp|avif|heic|tiff?|svg)$/],
 ['file-code', /json|javascript|xml|html|yaml|\.(tsx?|jsx?|py|css|sh|sql|rs|go|swift|ya?ml|toml)$/],
 ['file-text', /^text\/|\.(txt|md|log)$/],
];
function attachmentGlyph(name){
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use');
 svg.setAttribute('viewBox','0 0 256 256');svg.setAttribute('aria-hidden','true');
 use.setAttribute('href','#ph-'+name);svg.append(use);return svg;
}
function documentTile(item){
 const tile=document.createElement('button');
 tile.type='button';tile.className='study-capture-image document-tile';
 tile.dataset.imageId=item.id;tile.dataset.kind=item.kind;
 tile.setAttribute('aria-label',label(item));
 const icon=labelPrefix(item)==='Copy'?'clipboard-text':item.kind!=='note'
  ? fileIcons.find(([,pattern])=>pattern.test(item.file?.type||item.mediaType||'')||pattern.test(item.name.toLowerCase()))?.[0]||'file'
  : labelPrefix(item)==='Link'?'link':item.source==='paste'?'clipboard-text':'text-t';
 if(item.kind==='note' || (item.file && (item.file.type.startsWith('text/') || /\.(txt|md|csv|json|log)$/i.test(item.name)))){
  tile.previewText=()=>item.kind==='note'?item.text:item.file.text();
  tile.setAttribute('aria-haspopup','dialog');
  tile.addEventListener('click',()=>window.openAttachmentPreview(tile));
 }
 const glyph=attachmentGlyph(icon);
 if(icon==='file-zip' && document.documentElement.dataset.workspaceTheme==='light'){
  const mark=glyph.firstElementChild;
  mark.setAttribute('href','#attachment-zipper');
  mark.setAttribute('x','64');
  mark.setAttribute('width','128');
  mark.setAttribute('height','256');
 }
 tile.append(glyph);
 return tile;
}
if(model.text.trim())model.text=transcriptDraft(AnnotationModel.convertNoteReferences(model.text,model.notes,false));
function imageLink(image){
 if(image.kind==='note'||image.kind==='file'||(image.kind==='video'&&image.submissionId))return documentTile(image);
 const button=document.createElement('button');
 button.type='button';button.className='study-capture-image';button.dataset.imageId=image.id;button.dataset.kind=image.kind||'';
 button.setAttribute('aria-label','Preview '+image.name);
 button.setAttribute('aria-haspopup','dialog');
 const img=document.createElement('img');img.alt=image.name;button.append(img);
 if(image.width&&image.height){img.width=image.width;img.height=image.height}
 if(image.kind==='video'){
  button.previewFile=image.file;
  const play=document.createElement('i');play.className='video-play-mark';play.setAttribute('aria-hidden','true');
  play.append(attachmentGlyph('play-fill'));button.append(play);
 }
 button.addEventListener('click',event=>window.openAttachmentPreview(button,true,event));
 if(image.submissionId)window.loadHistoryImage(img,image);
 else if(imageData.has(image.id))img.src=imageData.get(image.id);
 else sendFromComposer({type:'study-image-get',id:image.id});
 return button;
}
const captureShelf=document.createElement('div');captureShelf.className='study-capture-shelf';$('#chat-attachments').before(captureShelf);captureShelf.append($('#chat-attachments'));
const captureMotion={id:'capture-tile-entrance',duration:420,easing:'cubic-bezier(0.16, 1, 0.3, 1)'};
const removalMotion={duration:300,easing:'cubic-bezier(0.2, 0.8, 0, 1)'};
const inputHeightMotion={duration:300,easing:'cubic-bezier(0.2, 0.8, 0, 1)',fill:'backwards'};
const floatingMotion=()=>trayForm.closest('[data-sidebar-collapsed]')?window.floatingComposerMotion:null;
let shelfSpring,inputHeightAnimation;
let syncComposerSurface;
const captureTray = $('#chat-attachments');
const trayForm = captureTray.closest('form');
captureTray.addEventListener('scroll', hideTooltip);
let newestCapturePending = false;
let trayScrollFrame = 0;
function revealNewestCapture() {
 if (!newestCapturePending || trayScrollFrame) return;
 trayScrollFrame = requestAnimationFrame(() => {
  trayScrollFrame = 0;
  // The expanded editor hides the tray. Finish the reveal when it returns.
  if (!captureTray.clientWidth || trayForm.matches('.composer-expanded, .composer-morphing') ||
      $('#attachment-preview').open) return;
  newestCapturePending = false;
  captureTray.scrollTo({
   left: captureTray.scrollWidth - captureTray.clientWidth,
   behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
 });
}
new ResizeObserver(revealNewestCapture).observe(captureTray);
new MutationObserver(revealNewestCapture).observe(trayForm, {attributes: true, attributeFilter: ['class']});
window.addEventListener('attachment-preview-closed',revealNewestCapture);
function removeReference(text,token){
 const pieces=text.split(token);
 return pieces.reduce((left,right)=>{
  if(left.endsWith('\n\n') && right.startsWith('\n\n'))return left+right.slice(2);
  if(left.endsWith(' ') && right.startsWith(' '))return left+right.slice(1);
  return left+right;
 });
}
function animateRemovedAttachment(tile){
 const motion=floatingMotion();
 if(!tile||(!motion&&!tile.querySelector('img'))||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const bounds=tile.getBoundingClientRect();
 const viewport=tile.closest('#chat-attachments, #composer-document')?.getBoundingClientRect();
 if(!bounds.width||!bounds.height||!viewport)return;
 const left=Math.max(bounds.left,viewport.left),right=Math.min(bounds.right,viewport.right);
 const top=Math.max(bounds.top,viewport.top),bottom=Math.min(bounds.bottom,viewport.bottom);
 if(right<=left||bottom<=top)return;
 const style=getComputedStyle(tile),ghost=tile.cloneNode(true);
 ghost.classList.add('removed-attachment-image');
 ghost.removeAttribute('data-image-id');
 ghost.inert=true;ghost.setAttribute('aria-hidden','true');
 Object.assign(ghost.style,{
  position:'fixed',zIndex:10001,pointerEvents:'none',left:bounds.left+'px',top:bounds.top+'px',
  width:bounds.width+'px',height:bounds.height+'px',margin:'0',
  border:style.border,borderRadius:style.borderRadius,cornerShape:style.cornerShape,
  backgroundColor:style.backgroundColor,
  clipPath:`inset(${top-bounds.top}px ${bounds.right-right}px ${bounds.bottom-bottom}px ${left-bounds.left}px)`,
 });
 const image=ghost.querySelector('img');
 if(image)image.style.objectFit=getComputedStyle(tile.querySelector('img')).objectFit;
 else {ghost.style.color=style.color;ghost.style.font=style.font;}
 document.body.append(ghost);
 const opacity=Number(getComputedStyle(tile.parentElement).opacity);
 const scaleDown=image&&tile.closest('#composer-document');
 if(scaleDown)ghost.style.transformOrigin=`${(left+right)/2-bounds.left}px ${(top+bottom)/2-bounds.top}px`;
 (tile.closest('.study-capture-thumb')??tile).style.visibility='hidden';
 const frames=scaleDown?[{opacity,scale:1},{opacity,scale:0}]:[{opacity},{opacity:0}];
 ghost.animate(frames,motion||removalMotion).finished.then(()=>ghost.remove(),()=>ghost.remove());
}
function removeAttachment(item,tile){
 hideTooltip();
 animateRemovedAttachment(tile);
 if(item.kind==='mac-screenshot')dispatchEvent(new CustomEvent('smart-dictation-remove-mac-screenshot',{detail:item.id}));
 model.images=model.images.filter(image=>image.id!==item.id);
 model.notes=model.notes.filter(note=>note.id!==item.id);
 const remaining=removeReference(input.value,reference(item));
 input.value=remaining.trim()?remaining:'';
 model.text=input.value;
 if(session)session.marks=session.marks.filter(mark=>mark.id!==item.id);
 renderImages();sizeInput(true);sendState();announce();
}
function renderImages(animateId){const box=$('#chat-attachments'),before=captureShelf.getBoundingClientRect().height;
 const existing=new Map([...box.children].map(el=>[el.dataset.imageId,el]));
 const children=attachments().map(image=>{if(existing.has(image.id))return existing.get(image.id);const wrap=document.createElement('div');wrap.className='study-capture-thumb';wrap.dataset.imageId=image.id;wrap.dataset.imageLabel=label(image);const remove=document.createElement('button');remove.type='button';remove.className='capture-remove';remove.setAttribute('aria-label','Remove '+label(image));remove.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14m0-14L5 19"/></svg>';remove.onclick=()=>removeAttachment(image,wrap.querySelector('.study-capture-image'));wrap.append(imageLink(image),remove);return wrap});
 // Retain the last visible tile while its shelf closes; model/draft removal is
 // immediate, and inert prevents interaction with the outgoing reference.
 if(children.length)for(const child of [...box.children])if(!children.includes(child))child.remove();
 for(const child of children)if(child.parentNode!==box)box.append(child);
 box.hidden=!children.length;box.inert=!children.length;
 captureShelf.style.height='';const after=captureShelf.getBoundingClientRect().height;
 if(!children.length&&before>0)box.hidden=false;
 if(window.ComposerSpring){
  if(!shelfSpring)shelfSpring=new ComposerSpring({height:before},value=>{captureShelf.style.height=Math.max(0,value.height)+'px'},()=>{
   if(!attachments().length){box.hidden=true;box.replaceChildren();}
   captureShelf.style.height='';
  },{timing:floatingMotion});
  shelfSpring.to({height:after},{height:before});
 }else{box.hidden=!children.length;if(box.hidden)box.replaceChildren();}
 if(animateId&&captureShelf.animate&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
  const added=children.find(el=>el.dataset.imageId===animateId);added?.animate([{transform:'scale(.92)',transformOrigin:'center bottom',opacity:0},{transform:'scale(1)',transformOrigin:'center bottom',opacity:1}],{...captureMotion,...floatingMotion()});
 }
 if (animateId) {
  newestCapturePending = true;
  revealNewestCapture();
 }
}

const history=document.createElement('div');history.className='chat-history';$('#chat-messages').before(history);history.append($('#chat-messages'));
const historyScroll=$('#chat-messages');
const historyJump=document.createElement('button');
historyJump.type='button';
historyJump.className='draft-scroll-end history-scroll-end';
historyJump.setAttribute('aria-label','Scroll to latest message');
historyJump.setAttribute('aria-controls',historyScroll.id);
historyJump.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16m-7-7 7 7 7-7"/></svg>';
history.append(historyJump);
let historyScrollFrame=0;
function updateHistoryScrollCue(){
 const more=!historyScrollFrame && historyScroll.scrollHeight-historyScroll.clientHeight-historyScroll.scrollTop>8;
 history.toggleAttribute('data-more-below',more);
 historyJump.disabled=!more;
}
function stopHistoryScroll(){
 cancelAnimationFrame(historyScrollFrame);
 historyScrollFrame=0;
 updateHistoryScrollCue();
}
historyJump.onclick=()=>{
 if(matchMedia('(prefers-reduced-motion: reduce)').matches){
  historyScroll.scrollTop=historyScroll.scrollHeight;
  updateHistoryScrollCue();
  return;
 }
 const start=historyScroll.scrollTop,began=performance.now(),duration=400;
 const clock=new KeyframeEffect(null,[],{duration,easing:'cubic-bezier(.2,.8,0,1)',fill:'both'});
 const motion=new Animation(clock);
 const step=now=>{
  motion.currentTime=Math.min(duration,now-began);
  const end=historyScroll.scrollHeight-historyScroll.clientHeight;
  historyScroll.scrollTop=start+(end-start)*clock.getComputedTiming().progress;
  if(motion.currentTime<duration)historyScrollFrame=requestAnimationFrame(step);
  else stopHistoryScroll();
 };
 historyScrollFrame=requestAnimationFrame(step);
 if(document.activeElement===historyJump)historyScroll.focus({preventScroll:true});
 updateHistoryScrollCue();
};
historyScroll.tabIndex=0;
for(const event of ['wheel','touchstart','pointerdown','keydown'])historyScroll.addEventListener(event,stopHistoryScroll,{passive:true});
historyScroll.addEventListener('scroll',updateHistoryScrollCue,{passive:true});
const historyCueObserver=new ResizeObserver(updateHistoryScrollCue);
historyCueObserver.observe(historyScroll);
historyCueObserver.observe($('#chat-transcript'));
// History owns the whole sidebar; only its scroll clearance follows the footer.
// This keeps the final message reachable while older messages pass behind glass.
{
 const panel=$('#chat-panel'),scroll=$('#chat-messages'),form=$('#chat-form');let frame=0;
 const sync=()=>{
  frame=0;if(form.classList.contains('composer-floating'))return;
  const bottom=history.getBoundingClientRect().bottom;
  const footer=[...panel.children].filter(node=>node!==history&&!node.matches('.history-expanded-layer')&&node.getClientRects().length).map(node=>node.getBoundingClientRect().top);
  const clearance=Math.ceil(Math.max(0,bottom-Math.min(bottom,...footer))+12);
  if(panel.style.getPropertyValue('--history-scroll-clearance')===clearance+'px')return;
  const pinned=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<8;
  panel.style.setProperty('--history-scroll-clearance',clearance+'px');
  if(pinned)scroll.scrollTop=scroll.scrollHeight;
  updateHistoryScrollCue();
 };
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(sync);};
 const observer=new ResizeObserver(schedule);
 const watchFooter=()=>{for(const node of panel.children)if(node!==history&&!node.matches('.history-expanded-layer'))observer.observe(node);schedule();};
 new MutationObserver(watchFooter).observe(panel,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class','hidden']});
 window.addEventListener('resize',schedule);watchFooter();
}
const announce=()=>{
 expandedComposer?.refresh();
 mirror?.set('draft',{text:input.value,images:model.images,notes:model.notes,messages:model.messages});
 sendFromComposer({type:'sidebar-study',id:model.id,state:model.state,text:input.value,messages:model.messages,images:model.images,notes:model.notes,captures:model.images.length});
};
const wave=new VoiceWaveform($('#voice-wave'),{quietThreshold:.0003,gain:7,responsePower:.55,adaptiveNoiseFloor:true,noiseFloorWeight:.8,speed:model.waveSpeed??.4,barWidth:model.waveBarWidth??2.5,gap:model.waveGap??2.5});let available=false,session=null;
$('#voice-status').classList.add('sr-only');
const cancelIcon=document.createElementNS('http://www.w3.org/2000/svg','svg');cancelIcon.setAttribute('viewBox','0 0 20 20');cancelIcon.setAttribute('aria-hidden','true');
const cancelPath=document.createElementNS('http://www.w3.org/2000/svg','path');cancelPath.setAttribute('d','M6 6l8 8M14 6l-8 8');cancelIcon.append(cancelPath);$('#voice-cancel').replaceChildren(cancelIcon);
const transcribing=document.createElement('span');transcribing.id='voice-transcribing';transcribing.textContent='Transcribing';transcribing.className='progress-shimmer';transcribing.setAttribute('aria-hidden','true');transcribing.hidden=true;$('#voice-wave').after(transcribing);
const finishIcon=document.createElement('span');finishIcon.className='voice-finish-icon';finishIcon.textContent='■';finishIcon.setAttribute('aria-hidden','true');
const spinner=document.createElement('span');spinner.className='voice-spinner';spinner.setAttribute('aria-hidden','true');$('#voice-finish').replaceChildren(finishIcon,spinner);
function sizeInput(shrink=false,instant=false){
 // Edits during a collapse change the destination of the whole surface.
 // Its measurement calls back with instant=true, avoiding a separate height animation.
 if(!instant&&expandedComposer?.geometry?.frame&&!expandedComposer.expanded){expandedComposer.morph(false);return;}
 const before=inputViewport.getBoundingClientRect().height;
 input.rows=$('#chat-form').classList.contains('composer-expanded')?2:1;
 input.style.height='auto';
 const style=getComputedStyle(input);
 const minimum=parseFloat(style.minHeight)||44;
 const lines=input.closest('[data-sidebar-collapsed]')?(session?1:2):5;
 const lineHeight=parseFloat(style.lineHeight);
 const padding=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom);
 const max=lines*lineHeight+padding;
 const contentHeight=input.scrollHeight;
 const height=Math.min(max,Math.max(minimum,contentHeight));
 input.dataset.targetHeight=String(height);
 // Give the caret its final text viewport before animating the outer reveal.
 input.style.height=height+'px';
 if(contentHeight<=height)input.scrollTop=0;
 window.refreshCompactReferences();
 const targetHeight=height+'px';
 const animate=!instant&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(!animate||inputViewport.style.height!==targetHeight){
  inputHeightAnimation?.cancel();
  inputHeightAnimation=null;
  inputViewport.style.height=targetHeight;
  if(animate&&before&&Math.abs(before-height)>.08){
   inputHeightAnimation=inputViewport.animate([{height:before+'px'},{height:targetHeight}],{...inputHeightMotion,...floatingMotion()});
   inputHeightAnimation.onfinish=()=>{
    inputHeightAnimation=null;
    expandedComposer?.updateAvailability();
   };
  }
  syncComposerSurface?.();
 }
 expandedComposer?.updateAvailability();
}
function status(){if(!session)return;$('#voice-status').textContent=session.state==='recording'?'Listening':session.state==='stopping'?'Transcribing':session.message||'Starting microphone…'}
function publishVoice(){
 if(session?.remote)return;
 mirror?.set('voice',session&&{id:session.id,state:session.state,startedAt:session.startedAt,message:session.message});
}
function mirrorMarker(kind,mark){
 wave.addMarker(kind);
 mirror?.signal('voice-marker',{kind,mark,id:session?.id});
}
window.addEventListener('composer-padding-change', () => {
 if (!expandedComposer?.expanded) sizeInput(false, true);
});
function sendState(){$('#chat-send').disabled=submitting||sendAfterCaptures||(session?session.state!=='recording':!pendingCaptures.size&&!input.value.trim()&&!model.images.length&&!model.notes.length)}
let chatHistory={prompts:[],replies:[],loading:false,error:''};
let submitting=false,sendAfterCaptures=false,lastSubmission;
const deliveryStatus=document.createElement('div');
deliveryStatus.className='chat-message assistant';
deliveryStatus.setAttribute('role','status');
deliveryStatus.hidden=true;
$('#chat-transcript').after(deliveryStatus);

function renderReplyStatus(){
 const reconnecting=/Reconnecting(?:…|\.{3})$/.test(chatHistory.error);
 const thinking=submitting || (chatHistory.loading && !reconnecting);
 const text=thinking?'Thinking...':chatHistory.error;
 if(deliveryStatus.textContent!==text){
  const progress=thinking?text:text.match(/Reconnecting(?:…|\.{3})$/)?.[0];
  if(progress){
   const label=document.createElement('span');
   label.className='progress-shimmer';
   label.textContent=progress;
   deliveryStatus.replaceChildren(text.slice(0,-progress.length),label);
  }else deliveryStatus.textContent=text;
 }
 deliveryStatus.hidden=!text;
 updateHistoryScrollCue();
}
const historyRows=new Map();
let pendingHistoryRender;
function flushHistoryRender(){
 if(!pendingHistoryRender)return;
 const options=pendingHistoryRender;
 pendingHistoryRender=undefined;
 renderMessages(options);
}
window.addEventListener('attachment-preview-closed',flushHistoryRender);
function renderMessages({follow=false, arriving=new Set()}={}){
 if($('#attachment-preview[open]')){
  pendingHistoryRender={
   follow:follow||pendingHistoryRender?.follow,
   arriving:new Set([...(pendingHistoryRender?.arriving||[]),...arriving]),
  };
  return;
 }
 const transcript=$('#chat-transcript'),scroll=$('#chat-messages');
 const atBottom=scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop<=8;
 const messages=new Map([...chatHistory.prompts,...model.messages].map(message=>[message.id,message]));
 const rows=chatHistory.replies.filter(reply=>!messages.has(reply.submissionId));
 for(const message of messages.values()){
  rows.push(message,...chatHistory.replies.filter(reply=>reply.submissionId===message.id));
 }
 const retained=new Set();
 for(const [index,message] of rows.entries()){
  retained.add(message.id);
  let row=historyRows.get(message.id);
  // Reuse unchanged rows across polls to preserve keyboard focus and open disclosures.
  const imageKey=JSON.stringify([...(message.images||[]),...(message.notes||[])].map(i=>[i.id,i.submissionId]));
  if(!row || row.text!==message.text || row.imageKey!==imageKey){
   const node=window.createHistoryMessage(message,imageLink);
   if(row)row.node.replaceWith(node);
   row={node,text:message.text,imageKey};
   historyRows.set(message.id,row);
  }
  if(transcript.children[index]!==row.node)transcript.insertBefore(row.node,transcript.children[index]||null);
  if(arriving.has(message.id) && !matchMedia('(prefers-reduced-motion: reduce)').matches)
   row.node.animate([{opacity:0,transform:'translateY(-5px)'},{opacity:1,transform:'none'}],{duration:220,easing:'cubic-bezier(.2,.8,0,1)'});
 }
 for(const [id,row] of historyRows)if(!retained.has(id)){row.node.remove();historyRows.delete(id);}
 window.measureHistoryExcerpts();
 renderReplyStatus();
 if(follow||atBottom)scroll.scrollTo({top:scroll.scrollHeight,behavior:arriving.size&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'});
}
window.addEventListener('original-chat-history',({detail})=>{
 if(!detail)return;
 const replies=Array.isArray(detail.replies)
  ?[...new Map(detail.replies.filter(reply=>reply?.id&&typeof reply.text==='string')
     .map(reply=>[reply.id,{...reply,role:'assistant'}])).values()]
  :chatHistory.replies;
 const prompts=Array.isArray(detail.prompts)
  ?detail.prompts.filter(prompt=>prompt?.id && typeof prompt.text==='string').map(({id,text,images,notes})=>({id,text,images,notes,role:'user'}))
  :chatHistory.prompts;
 const changed=JSON.stringify(replies)!==JSON.stringify(chatHistory.replies) || JSON.stringify(prompts)!==JSON.stringify(chatHistory.prompts);
 const arriving=new Set(chatHistory.loading ? replies.filter(reply=>!chatHistory.replies.some(old=>old.id===reply.id)).map(reply=>reply.id) : []);
 chatHistory={prompts,replies,loading:!!detail.loading,error:detail.error||''};
 if(changed)renderMessages({arriving});else renderReplyStatus();
});
function render(){
 const processing=session?.state==='stopping';$('#chat-form').classList.toggle('voice-transcribing',processing);transcribing.hidden=!processing;$('#voice-recording').setAttribute('aria-busy',String(processing));$('#voice-finish').setAttribute('aria-label',processing?'Transcribing':'Finish dictation');$('#voice-finish').title=processing?'Transcribing':'Finish dictation';if(processing)wave.stop();
 $('#chat-form').classList.toggle('voice-active',!!session);$('#voice-recording').hidden=!session;$('#voice-status').hidden=!session;input.disabled=false;input.value=model.text||'';
 (session?$('#voice-recording'):$('.chat-actions')).append($('#chat-send'));
 renderImages();
 sendState();const sendLabel=window.LiveAnnotationHost?.linked===false?'Save local draft':'Send message';
 $('#chat-send').title=sendLabel;$('#chat-send').setAttribute('aria-label',sendLabel);
 $('#chat-attach').disabled=false;$('#chat-attach').title='Add attachments';$('#chat-voice').disabled=!available;$('#chat-voice').title=available?'Start dictation':'Dictation unavailable';$('#chat-voice').setAttribute('aria-label','Start dictation');$('#voice-finish').disabled=session?.state==='stopping';
 if(session)status();else wave.stop();sizeInput();expandedComposer?.refresh();
}
// Recognition revisions stay separate from the editable typed draft until recording ends.
function updateWords(words){if(!session||!words?.some(w=>w.text?.trim()))return;session.words=words}
function command(command){sendFromComposer({type:'study-voice-command',command,id:session.id,locale:navigator.language||'en-US'})}
function submitDraft(){
 if(pendingCaptures.size){
  sendAfterCaptures=true;sendState();dispatchEvent(new Event('finish-pending-laser-capture'));return;
 }
 // The light and dark frames represent one composer, including its send action.
 if(mirror && navigator.locks){
  return navigator.locks.request('bvm-website-composer-send',{ifAvailable:true},lock=>{
   if(lock)return deliverDraft();
  });
 }
 return deliverDraft();
}
async function deliverDraft(){
 if(pendingCaptures.size||submitting)return;const text=transcriptDraft();if(!text&&!model.images.length&&!model.notes.length)return;
 const draftKey=()=>JSON.stringify([transcriptDraft(),model.images,model.notes]);
 const key=draftKey();
 if(lastSubmission?.key!==key)lastSubmission={key,id:window.createPreviewId()};
 const sentInput=input.value;
 const expandedText=AnnotationModel.convertNoteReferences(text,model.notes,true);
 const message={id:lastSubmission.id,text:expandedText.length<=40000?expandedText:text,images:model.images.map(item=>({...item})),notes:model.notes.map(item=>({...item}))};
 if(!window.LiveAnnotationHost){$('#chat-activity').textContent='The chat connection did not load. Reload the sidebar; your draft is preserved.';return}
 submitting=true;sendState();$('#chat-send').setAttribute('aria-busy','true');renderReplyStatus();
 try{
  const host=window.LiveAnnotationHost;
  const draft=host.includeAttachmentData
   ?{...message,images:message.images.map(item=>({...item,data:imageData.get(item.id)}))}
   :message;
  const receipt=await host.submit(draft);
  if(receipt?.id)message.id=receipt.id;
  $('#chat-activity').textContent=host.linked===false?'Saved locally. No chat is connected.':'';
 }catch(error){
  $('#chat-activity').textContent=error.message||'Could not send. Your draft is still here.';
  return;
 }finally{
  submitting=false;sendState();$('#chat-send').removeAttribute('aria-busy');renderReplyStatus();
 }
 lastSubmission=null;
 if(!model.messages.some(existing=>existing.id===message.id))model.messages.push(message);
 // The paired frame can edit the shared draft while this frame awaits its receipt.
 const sameDraft=draftKey()===key;
 const usesSentPrefix=input.value.startsWith(sentInput);
 const delivered=new Set([...message.images,...message.notes].map(item=>item.id));
 if(floatingMotion()&&(sameDraft||usesSentPrefix)){
  const visibleArea=expandedComposer?.expanded?$('#composer-document'):captureTray;
  for(const tile of visibleArea.querySelectorAll('.study-capture-image, blockquote[data-image-id]')){
   if(delivered.has(tile.dataset.imageId))animateRemovedAttachment(tile);
  }
 }
 if(sameDraft){model.images=[];model.notes=[];model.text='';input.value=''}
 else if(usesSentPrefix){
  model.images=model.images.filter(item=>!delivered.has(item.id));
  model.notes=model.notes.filter(item=>!delivered.has(item.id));
  for(const item of attachments()){
   if(Number.isFinite(item.offset))item.offset=Math.max(0,item.offset-sentInput.length);
  }
  input.value=model.text=input.value.slice(sentInput.length);
 }
 renderMessages({follow:true});render();announce();
 if(sameDraft){
  if(expandedComposer?.expanded)expandedComposer.toggle(false);
  input.focus({preventScroll:true});
 }
}
input.oninput=()=>{
 const before=model.text||'',after=input.value;let start=0,end=before.length,nextEnd=after.length;
 while(start<end&&start<nextEnd&&before[start]===after[start])start++;
 while(end>start&&nextEnd>start&&before[end-1]===after[nextEnd-1]){end--;nextEnd--}
 for(const image of attachments())if(Number.isFinite(image.offset)&&image.offset>start)image.offset=image.offset>=end?image.offset+nextEnd-end:nextEnd;
 model.text=input.value;sizeInput();
 if(input.selectionStart===after.length)window.refreshCompactReferences(Infinity);
 sendState();announce()};
function addTextNote(text, source) {
 const time=Date.now(),note=numberAttachment({id:window.createPreviewId(),kind:'note',text,source,time,addedAt:time});
 note.name=label(note);
 model.notes.push(note);
 if(session){
  const mark={id:note.id,kind:'note',number:note.number,token:reference(note),text,time:Math.max(0,(time-session.startedAt)/1000)};
  session.marks.push(mark);
  mirrorMarker('note',mark);
 }
 return note;
}
$('#chat-form').addEventListener('paste',event=>{
 const editor=event.target.closest('#chat-input, #composer-document');
 const clipboard=event.clipboardData;
 if(!editor||!clipboard||clipboard.files.length||event.defaultPrevented)return;
 const text=clipboard.getData('text/plain');
 const lineCount=text.replace(/(?:\r\n|\r|\n)$/,'').split(/\r\n|\r|\n/).length;
 const recording=session && session.state!=='stopping';
 if(lineCount<=8&&!recording&&!isLink(text))return;
 if(!text.trim())return;
 if(text.length>40000)return; // The file paste handler preserves longer text as a .txt attachment.
 event.preventDefault();
 const note=addTextNote(text,'paste');
 if(!session){
  if(editor===input){
   const {selectionStart:start,selectionEnd:end,value}=input;
   const token=(start&&!/\s$/.test(value.slice(0,start))?' ':'')+reference(note)+
     (end<value.length&&!/^\s/.test(value.slice(end))?' ':'');
   input.setRangeText(token,start,end,'end');
   input.dispatchEvent(new Event('input'));
  }else expandedComposer.insertCapture(note,true);
 }
 renderImages(note.id);sizeInput();sendState();announce();
});
$('#chat-form').addEventListener('keydown',e=>{
 if(e.key!=='Enter'||e.shiftKey||e.metaKey||e.ctrlKey||e.altKey||e.isComposing||e.keyCode===229||
    !e.target.closest('#chat-input, #composer-document')||e.target.closest('button,a'))return;
 e.preventDefault();
 if(e.repeat)return;
 if(!session){submitDraft();return;}
 if(session.state==='stopping')return;
 const text=input.value.trim();if(!text)return;
 const note=addTextNote(text,'typed');
 input.value='';model.text='';renderImages(note.id);sizeInput();sendState();announce();
});
$('#chat-voice').onclick=event=>{if(!available||session)return;$('#chat-activity').textContent='';session={id:window.createPreviewId(),state:'starting',words:[],marks:[],startedAt:Date.now()};publishVoice();command('start');render();wave.start();if(event.isTrusted)input.focus()};
$('#voice-finish').onclick=()=>{
 if(!session||session.state==='stopping')return;
 if(session.remote){mirror?.signal('voice-command',{id:session.id,command:'stop'});return;}
 session.state='stopping';publishVoice();render();input.focus();command('stop');
};
$('#voice-cancel').onclick=()=>{
 if(!session)return;
 if(session.remote){mirror?.signal('voice-command',{id:session.id,command:'cancel'});return;}
 command('cancel');for(const mark of session.marks){const item=attachments().find(i=>i.id===mark.id);if(item)item.offset=input.value.length}
 session=null;publishVoice();model.state='idle';render();announce();input.focus();
};
const sharedMedia=new Map(),captureOrigins=new Map();
function capturesSettled(){
 completeVoice();
 if(!pendingCaptures.size&&sendAfterCaptures){sendAfterCaptures=false;sendState();submitDraft()}
}
window.addEventListener('voice-demo-to-composer',({ detail: data })=>{
 const e = { data };
 if(e.data?.type==='study-capture-pending'){pendingCaptures.add(e.data.id);if(expandedComposer?.expanded&&!session)captureOrigins.set(e.data.id,expandedComposer.insertionOffset());sendState();return}
 if(e.data?.type==='study-capture-cancel'||e.data?.type==='study-capture-error'){
  pendingCaptures.delete(e.data.id);captureOrigins.delete(e.data.id);
  if(e.data.message){$('#chat-activity').textContent=e.data.message;sendAfterCaptures=false;if(session)session.submit=false;}
  sendState();capturesSettled();return;
 }
 if(e.data?.type==='study-capture'){
  const image=e.data.image;if(!pendingCaptures.has(image?.id))return;$('#chat-activity').textContent='';pendingCaptures.delete(image.id);imageData.set(image.id,image.data);const {data,...attachment}=image;
  const metadata=numberAttachment({...attachment,addedAt:Date.now()});
  if(!metadata.file)metadata.name=label(metadata)+'.png';
  model.images.push(metadata);
  sharedMedia.set(image.id,image.data);mirror?.set('media',[...sharedMedia]);
  if(session){
   const mark={id:image.id,number:metadata.number,token:reference(metadata),time:Math.max(0,(image.time-session.startedAt)/1000)};
   session.marks.push(mark);
   if(session.state!=='stopping')mirrorMarker(image.kind,mark);
  }
  else if(expandedComposer?.expanded)expandedComposer.insertCapture(metadata);
  else {
   const offset=Math.min(input.value.length,captureOrigins.get(image.id)??input.selectionStart??input.value.length);
   const before=input.value.slice(0,offset),after=input.value.slice(offset);
   const token=(before&&!/\s$/.test(before)?' ':'')+reference(metadata)+(after&&!/^\s/.test(after)?' ':'');
   input.setRangeText(token,offset,offset,'end');model.text=input.value;
  }
  captureOrigins.delete(image.id);
  renderImages(image.id);sizeInput();sendState();announce();capturesSettled();return;
 }
 if(e.data?.type==='study-image-data'){imageData.set(e.data.id,e.data.data);for(const button of document.querySelectorAll('.study-capture-image'))if(button.dataset.imageId===e.data.id){button.querySelector('img').src=e.data.data}return}
 if(e.data?.type==='study-image-error'){imageData.delete(e.data.id);$('#chat-activity').textContent=e.data.message;for(const button of document.querySelectorAll('.study-capture-image'))if(button.dataset.imageId===e.data.id){button.title=e.data.message;button.querySelector('img').alt='Screenshot unavailable — remove and recapture'}return}
 if(e.data?.type==='study-rail-settings'){expandedComposer?.setMapSettings(e.data.settings);return}
 if(e.data?.type==='study-wave-settings'){wave.setSpeed(e.data.speed);wave.setGeometry(e.data.barWidth,e.data.gap);return}
 if(e.data?.type==='study-wave-marker-tint'){
  const {adjacentTint,outerTint,connectorOpacity}=e.data;
  wave.markerTints=[adjacentTint,Math.min(adjacentTint,outerTint)];
  wave.connectorOpacity=connectorOpacity/100;
  return;
 }
 if(e.data?.type==='study-voice-capability'){available=e.data.available===true;render();return}
 if(e.data?.type!=='study-voice-event'||!session||e.data.event?.id!==session.id)return;const event=e.data.event;
 if(event.type==='ready'){
  if(session.state!=='stopping'){
   if(Number.isFinite(event.startedAt)){
    const shift=(session.startedAt-event.startedAt)/1000;
    for(const mark of session.marks)mark.time=Math.max(0,mark.time+shift);
    session.startedAt=event.startedAt;
   }
   session.state='recording';status();sendState();publishVoice();
  }
 }
 else if(event.type==='permission'){session.message=event.message;status();publishVoice()}
 else if(event.type==='level'){wave.setLevel(event.value);mirror?.signal('voice-level',{id:session.id,value:event.value});}
 else if(event.type==='words')updateWords(event.words);
 else if(event.type==='stopping'){session.state='stopping';render();publishVoice()}
 else if(event.type==='error'){$('#chat-activity').textContent=event.code==='no_speech'?'':event.message;mirror?.signal('voice-error',{id:session.id,message:$('#chat-activity').textContent});session.submit=false}
 else if(event.type==='done'){updateWords(event.words);session.finished=true;session.state='stopping';render();completeVoice()}
});
function completeVoice(){
 if(!session?.finished||pendingCaptures.size)return;const submit=session.submit;
 const spoken=AnnotationModel.timeline(session.words,session.marks);
 const prefix=input.value.trim()?input.value+'\n\n':'';
 model.text=transcriptDraft(prefix+spoken);
 session=null;publishVoice();model.state='idle';
 if(expandedComposer?.expanded)expandedComposer.followBottom=true;
 render();
 if(!expandedComposer?.expanded)window.refreshCompactReferences(Infinity);
 announce();
 mirror?.signal('dictation-finished');
 if(submit)submitDraft();
}
function finishAndSend(){
 if(session?.state!=='recording')return;
 session.submit=true;session.state='stopping';publishVoice();render();input.focus();command('stop');
 dispatchEvent(new Event('finish-pending-laser-capture'));
}
$('#chat-form').onsubmit=e=>{
 e.preventDefault();
 if(session?.remote){mirror?.signal('voice-command',{id:session.id,command:'send'});return;}
 if(session)finishAndSend();else submitDraft();
};
if(window.ExpandedComposer)expandedComposer=new ExpandedComposer({form:$('#chat-form'),input,inputViewport,hideTooltip,sizeInput,measureCompact:read=>{
 // Measure the destination shelf, while leaving its visible spring untouched.
 const box=$('#chat-attachments'),height=captureShelf.style.height,hidden=box.hidden;
 captureShelf.style.height='';box.hidden=!attachments().length;
 try{return read();}finally{captureShelf.style.height=height;box.hidden=hidden;}
},images:()=>model.images,notes:()=>model.notes,recording:()=>!!session,text:()=>session?attachments().map(reference).join(' '):transcriptDraft(input.value,false),image:imageLink,remove:removeAttachment,change:(text,removed=[],restored=[])=>{
 input.value=text;model.text=text;
 if(removed.length||restored.length){
  const ids=new Set(removed.map(item=>item.id));
  model.images=model.images.filter(item=>!ids.has(item.id));
  model.notes=model.notes.filter(item=>!ids.has(item.id));
  for(const item of restored)(item.kind==='note'?model.notes:model.images).push(item);
  renderImages();
 }
 sendState();announce();
},onToggle:value=>mirror?.set('expanded',value)});
{
 // Fill and outline share the same SVG so both follow the input on each animation frame.
 const form=$('#chat-form'),button=expandedComposer?.button,material=document.createElement('div');material.className='composer-material';material.setAttribute('aria-hidden','true');material.inert=true;
 const ns='http://www.w3.org/2000/svg',surface=document.createElementNS(ns,'svg'),fill=document.createElementNS(ns,'path'),rim=document.createElementNS(ns,'path'),defs=document.createElementNS(ns,'defs');
 fill.id='composer-material-contour';
 const glassClip=document.createElementNS(ns,'clipPath'),glassContour=document.createElementNS(ns,'use');
 glassClip.id='composer-glass-clip';glassContour.setAttribute('href','#'+fill.id);
 glassClip.append(glassContour);
 const gradient=document.createElementNS(ns,'linearGradient');
 gradient.id='composer-glass-rim';gradient.setAttribute('x2','0');gradient.setAttribute('y2','1');
 for(const [offset,color] of [[0,'--pill-stroke-color'],[1,'--pill-stroke-bottom']]){
  const stop=document.createElementNS(ns,'stop');
  stop.setAttribute('offset',String(offset));stop.style.stopColor=`var(${color})`;gradient.append(stop);
 }
 const rimPaint=document.createElementNS(ns,'pattern');
 rimPaint.id='composer-glass-rim-paint';
 rimPaint.setAttribute('viewBox','0 0 100 100');
 rimPaint.setAttribute('preserveAspectRatio','none');
 rimPaint.setAttribute('width','1');
 rimPaint.setAttribute('height','1');
 function rimSwatch(paint){
  const swatch=document.createElementNS(ns,'rect');
  swatch.setAttribute('width','100');swatch.setAttribute('height','100');
  swatch.setAttribute('fill',`url(#${paint})`);rimPaint.append(swatch);
  return swatch;
 }
 rimSwatch(gradient.id);
 for(const [side,x] of [['left',0],['right',100]]){
  const glow=document.createElementNS(ns,'radialGradient');
  glow.id='composer-rim-glow-'+side;
  for(const [name,value] of Object.entries({gradientUnits:'userSpaceOnUse',cx:'0',cy:'0',r:'1',gradientTransform:`translate(${x} 50) scale(14 42)`}))glow.setAttribute(name,value);
  for(const [offset,opacity] of [[0,.55],[1,0]]){
   const stop=document.createElementNS(ns,'stop');
   stop.setAttribute('offset',String(offset));stop.setAttribute('stop-opacity',String(opacity));
   stop.style.stopColor='var(--la-icon)';
   glow.append(stop);
  }
  defs.append(glow);
  rimSwatch(glow.id).classList.add('composer-rim-glow', 'composer-rim-glow-'+side);
 }
 defs.append(glassClip,gradient,rimPaint);
 fill.classList.add('composer-material-fill');rim.classList.add('composer-material-outline');surface.append(defs,fill,rim);material.append(surface);form.prepend(material);let silhouette='';
 const strip=$('#chat-attachments'),clips=new Map();
 const tag=document.createElement('span');
 tag.className='floating-image-tag';

 tag.setAttribute('aria-hidden','true');
 const sidebar=$('#workspace-sidebar');
 const tagLayer=document.createElement('div');
 tagLayer.className='attachment-tag-layer';
 tagLayer.setAttribute('aria-hidden','true');
 tagLayer.append(tag);
 sidebar.append(tagLayer);
 let clipId=0,clipFrame=0,localHover=null,peerHover=null,activeTile,pointer;
 function scheduleClips(){
  if(!clipFrame)clipFrame=requestAnimationFrame(syncClips);
 }
 function syncClips(){
  clipFrame=0;
  const visible=!strip.inert&&strip.getClientRects().length&&!form.classList.contains('composer-expanded')&&!document.querySelector('#attachment-preview[open]');
  const hit=visible&&pointer?document.elementFromPoint(pointer.x,pointer.y):null;
  const underPointer=hit&&strip.contains(hit)?hit.closest('.study-capture-thumb'):null;
  const focused=visible&&!pointer?strip.querySelector(':focus-visible')?.closest('.study-capture-thumb'):null;
  const local=underPointer||focused;
  const localId=local?.dataset.imageId??null;
  if(localHover!==localId){localHover=localId;mirror?.signal('thumbnail-hover',localId);}
  const remote=visible&&!local&&peerHover?[...strip.children].find(item=>item.dataset.imageId===peerHover):null;
  const tile=visible?(local||remote||
   (hit&&strip.contains(hit)?null:strip.querySelector('[data-preview-hover="true"]'))):null;
  const image=tile?.querySelector('.study-capture-image');
  const a=image?.getBoundingClientRect(),bounds=strip.getBoundingClientRect();
  const shown=a&&a.right>bounds.left&&a.left<bounds.right?tile:null;
  if(activeTile!==shown){
   activeTile?.removeAttribute('data-active-hover');
   shown?.setAttribute('data-active-hover','');
   activeTile=shown;
  }
  tag.toggleAttribute('data-visible',Boolean(shown));
  if(shown){
   tag.textContent=tile.dataset.imageLabel;
   const b=tagLayer.getBoundingClientRect();
   tag.style.left=((a.left+a.right)/2-b.left)+'px';
   tag.style.top=(a.top-b.top)+'px';
  }
  const elements=new Set(strip.querySelectorAll('.study-capture-image, .study-note-tile, .study-capture-thumb > .capture-remove'));
  const viewport=surface.getScreenCTM();
  if(!viewport)return;
  for(const [element,{clip}] of clips){
   if(!elements.has(element)){clip.remove();clips.delete(element);}
  }
  for(const element of elements){
   const box=element.getBoundingClientRect();
   if(!box.width||!box.height)continue;
   if(!clips.has(element)){
    const clip=document.createElementNS(ns,'clipPath'),path=document.createElementNS(ns,'use');
    clip.id='composer-attachment-clip-'+ ++clipId;
    path.setAttribute('href','#'+fill.id);
    clip.append(path);defs.append(clip);clips.set(element,{clip,path});
    element.style.clipPath='url(#'+clip.id+')';
   }
   // Use the same contour for media and delete buttons, including while they scale.
   const sx=box.width/parseFloat(getComputedStyle(element).width),sy=box.height/parseFloat(getComputedStyle(element).height);
   const matrix=new DOMMatrix([1/sx,0,0,1/sy,-box.left/sx,-box.top/sy]).multiply(viewport);
   const path=clips.get(element).path;
   const transform=matrix.toString();
   if(path.getAttribute('transform')!==transform)path.setAttribute('transform',transform);
   if(element.getAnimations().length||element.parentElement.getAnimations().length)scheduleClips();
  }
 }
 let tabFrame=0;
 const sync=syncComposerSurface=()=>{
  const style=getComputedStyle(form),buttonTop=button?parseFloat(getComputedStyle(button).top)||0:0,rect=form.getBoundingClientRect();
  const border=key=>parseFloat(style[key])||0,cap=Math.max(0,-buttonTop-border('borderTopWidth')),w=rect.width,h=rect.height+cap,center=w/2;
  if(!w||!h)return;
  Object.assign(material.style,{left:-border('borderLeftWidth')+'px',right:-border('borderRightWidth')+'px',top:buttonTop+'px',bottom:-border('borderBottomWidth')+'px'});
  material.style.setProperty('--composer-cap',cap+'px');
  const rise=parseFloat(getComputedStyle(button).getPropertyValue('--tab-rise'))||0;
  const hasTab=rise>0;
  const floating=Boolean(form.closest('[data-sidebar-collapsed]'));
  const topLimit=hasTab?Math.max(0,center-48):center;
  const radii=['borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius'].map((key,index)=>Math.min(parseFloat(style[key])||0,index<2?topLimit:center,rect.height/2));
  const contour=(inset,topOnly=false)=>{
   const [tl,tr,br,bl]=radii.map(radius=>Math.max(0,radius-inset)),left=inset,right=w-inset,top=cap+inset,bottom=h-inset,t=cap*rise/28,crest=top-cap*rise;
   let d=`M${topOnly?0:left+tl} ${top}`;
   if(hasTab)d+=`H${center-48}C${center-39} ${top} ${center-35} ${top-5*t} ${center-35} ${top-12*t}C${center-35} ${crest+7*t} ${center-28} ${crest} ${center-19} ${crest}H${center+19}C${center+28} ${crest} ${center+35} ${crest+7*t} ${center+35} ${crest+16*t}C${center+35} ${crest+23*t} ${center+39} ${top} ${center+48} ${top}`;
   if(topOnly)return d+`H${w}`;
   return d+`H${right-tr}Q${right} ${top} ${right} ${top+tr}V${bottom-br}Q${right} ${bottom} ${right-br} ${bottom}H${left+bl}Q${left} ${bottom} ${left} ${bottom-bl}V${top+tl}Q${left} ${top} ${left+tl} ${top}Z`;
  };
  const shape=contour(0);
  const flush=!floating&&form.matches('.composer-expanded:not(.composer-morphing)');
  const outline=contour((parseFloat(getComputedStyle(rim).strokeWidth)||0)/2,flush);
  if(shape!==silhouette || rim.getAttribute('d')!==outline){
   silhouette=shape;
   surface.setAttribute('viewBox',`0 0 ${w} ${h}`);
   fill.setAttribute('d',shape);
   rim.setAttribute('d',outline);
  }
  if(!clipFrame)syncClips();
 };
 window.addEventListener('composer-geometry-change',()=>{
  if(expandedComposer?.expanded||expandedComposer?.geometry?.frame)expandedComposer.morph(expandedComposer.expanded);
  else sizeInput(false,true);
  sync();
 });
 const followTab=()=>{
  cancelAnimationFrame(tabFrame);
  const draw=()=>{sync();if(button.getAnimations().length)tabFrame=requestAnimationFrame(draw)};
  tabFrame=requestAnimationFrame(draw);
 };
 new MutationObserver(followTab).observe(button,{attributes:true,attributeFilter:['class']});
 new ResizeObserver(sync).observe(form);
 new MutationObserver(sync).observe(form,{attributes:true,attributeFilter:['style','class']});
 new MutationObserver(scheduleClips).observe(strip,{childList:true});
 new ResizeObserver(scheduleClips).observe(tag);
 function trackPointer(event){
  pointer=event.pointerType==='touch'?null:{x:event.clientX,y:event.clientY};
  scheduleClips();
 }
 for(const type of ['pointermove','pointerover','wheel'])strip.addEventListener(type,trackPointer,{passive:true});
 strip.addEventListener('pointerleave',()=>{pointer=null;scheduleClips();});
 document.addEventListener('keydown',()=>{pointer=null;scheduleClips();});
 new ResizeObserver(scheduleClips).observe(sidebar);
 new MutationObserver(scheduleClips).observe($('#attachment-preview'),{attributes:true,attributeFilter:['open']});
 strip.addEventListener('scroll',scheduleClips,{passive:true});
 for(const event of ['pointerover','pointerout','focusin','focusout','transitionrun'])strip.addEventListener(event,scheduleClips);
 window.addEventListener('attachment-layout-change',scheduleClips);
 mirror?.on('thumbnail-hover',id=>{peerHover=id;scheduleClips();});
 if(button)new MutationObserver(sync).observe(button,{attributes:true,attributeFilter:['class']});sync();
}
mirror?.on('media',entries=>{
 for(const [id,data] of entries){sharedMedia.set(id,data);imageData.set(id,data);}
 for(const image of document.querySelectorAll('.study-capture-image')){
  const img=image.querySelector('img'),data=imageData.get(image.dataset.imageId);
  if(img&&data&&!img.getAttribute('src'))img.src=data;
 }
});
mirror?.on('draft',draft=>{
 const changed=(before,after)=>before.length!==after.length||before.some((value,index)=>value.id!==after[index].id);
 const attachmentsChanged=changed(model.images,draft.images)||changed(model.notes,draft.notes);
 const messagesChanged=changed(model.messages,draft.messages);
 const compactText=AnnotationModel.convertNoteReferences(draft.text,draft.notes,false);
 const textChanged=input.value!==compactText;
 model.images=draft.images;model.notes=draft.notes;model.messages=draft.messages;
 if(textChanged)input.value=model.text=compactText;
 if(messagesChanged)renderMessages();
 if(attachmentsChanged)renderImages();
 if(textChanged||attachmentsChanged)sizeInput();
 sendState();expandedComposer?.refresh();
});
mirror?.on('dictation-finished',()=>{
 if(expandedComposer?.expanded){
  expandedComposer.followBottom=true;
  expandedComposer.keepBottom();
  expandedComposer.updateCurrentSection();
 }else window.refreshCompactReferences(Infinity);
});
mirror?.on('voice',state=>{
 if(session&&!session.remote)return;
 const starting=state&&state.id!==session?.id;
 const changed=state?.state!==session?.state;
 session=state?{words:[],marks:[],...(starting?null:session),...state,remote:true}:null;
 if(changed)render();
 if(starting)wave.start();
 if(session)status();
});
mirror?.on('voice-level',({id,value})=>{if(session?.remote&&session.id===id)wave.setLevel(value);});
mirror?.on('voice-marker',({id,kind,mark})=>{
 if(session?.id!==id)return;
 session.marks.push(mark);wave.addMarker(kind);
});
mirror?.on('voice-error',({id,message})=>{if(session?.remote&&session.id===id)$('#chat-activity').textContent=message;});
mirror?.on('voice-command',({id,command})=>{
 if(session?.id!==id||session.remote)return;
 if(command==='stop')$('#voice-finish').click();
 if(command==='cancel')$('#voice-cancel').click();
 if(command==='send')finishAndSend();
});
// The divider changes panel width without firing a window resize.
let previousPanelWidth;
new ResizeObserver(([entry])=>{
 const width=entry.contentRect.width;
 if(width===previousPanelWidth)return;
 previousPanelWidth=width;
 if(expandedComposer?.geometry?.frame)expandedComposer.morph(expandedComposer.expanded);
 else if(expandedComposer?.expanded)expandedComposer.place(expandedComposer.targetRect());
 else sizeInput(false,true);
}).observe($('#chat-panel'));
mirror?.on('expanded',value=>{if(expandedComposer&&expandedComposer.expanded!==value){hideTooltip();expandedComposer.morph(value);}});
mirror?.scroll('attachment-scroll',$('#chat-attachments'));
mirror?.scroll('message-scroll',$('#chat-messages'));
if(expandedComposer)mirror?.scroll('expanded-draft-scroll',expandedComposer.document);
renderMessages();render();sendFromComposer({type:'study-voice-hello'});
if(model.startExpanded===true)expandedComposer?.morph(true);
window.kitReloadBlocked=()=>Boolean(session||submitting||chatHistory.loading||pendingCaptures.size||
 input.value||model.images.length||model.notes.length||document.querySelector('#attachment-preview[open]'));
})();
