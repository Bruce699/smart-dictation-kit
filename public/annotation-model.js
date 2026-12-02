// Shared by the overlay, draft timeline and isolated tests.
(function(root){
 function rectangle(a,b){return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)}}
 // Pointer positions are viewport CSS pixels; image dimensions are bitmap pixels.
 // Round both edges so fractional zoom never moves or enlarges the selected area.
 function cropRectangle(rect,viewport,bitmap){
  const sx=bitmap.width/viewport.width,sy=bitmap.height/viewport.height;
  const x=Math.max(0,Math.min(bitmap.width,Math.round(rect.x*sx))),y=Math.max(0,Math.min(bitmap.height,Math.round(rect.y*sy)));
  const right=Math.max(x,Math.min(bitmap.width,Math.round((rect.x+rect.width)*sx))),bottom=Math.max(y,Math.min(bitmap.height,Math.round((rect.y+rect.height)*sy)));
  return {x,y,width:right-x,height:bottom-y};
 }
 function opacity(age){return Math.max(0,Math.min(1,1-(age-650)/900))}
 function isLink(text){
  const url=text?.trim();
  if(!url || /\s/.test(url))return false;
  const explicit=/^https?:\/\//i.test(url);
  if(!explicit&&!/^(?:www\.|[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|io|ai|dev|design|app|co|edu)(?:[/:?#]|$))/i.test(url))return false;
  try{return Boolean(new URL(explicit?url:'https://'+url).hostname)}catch{return false}
 }
 function attachmentType(item){
  if(item.kind==='note')return isLink(item.text)?'Link':item.source==='paste'?'Copy':'Text';
  if(item.kind==='video')return 'Video';
  if(item.kind!=='file')return 'Image';
  if(item.source==='paste')return 'Copy';
  const mediaType=item.mediaType||item.file?.type;
  if(mediaType==='application/pdf')return 'PDF';
  const extension=/\.([a-z0-9]{1,16})$/i.exec(item.name||'')?.[1];
  if(extension)return extension.toUpperCase();
  const subtype=mediaType?.split('/')[1];
  return subtype && /^[a-z0-9]{1,16}$/i.test(subtype) && subtype!=='octet-stream'?subtype.toUpperCase():'File';
 }
 function labelPrefix(item){
  return item.labelType || (item.kind==='file'?'File':item.kind==='video'?'Video':item.kind==='note'?'Text':'Image');
 }
 function label(item){
  return item.label || (item.kind==='file'&&!item.labelType?item.name:labelPrefix(item)+' '+item.number);
 }
 function reference(item){
  if(item.kind==='file'&&!item.labelType)return '[File '+item.number+': '+item.name+']';
  return '['+label(item)+']';
 }
 // Keep full note bodies out of the editable text, including its caret offsets.
 function convertNoteReferences(text,notes,expand){
  if(!notes.length || (!expand && !/\[(?:Text|Copy|Link) \d+: /.test(text)))return text;
  const replacements=new Map(notes.map(note=>{
   const short=reference(note),full='['+label(note)+': '+note.text+']';
   return expand?[short,full]:[full,short];
  }));
  const tokens=[...replacements.keys()].sort((a,b)=>b.length-a.length);
  const pattern=tokens.map(token=>token.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
  return text.replace(new RegExp(pattern,'g'),token=>replacements.get(token));
 }
 function timeline(words,marks){
  const events=[...words.map((word,index)=>({...word,at:word.end,index,kind:'word'})),...marks.map((mark,index)=>({...mark,at:mark.time,index,kind:mark.kind==='note'?'note':'image'}))].sort((a,b)=>a.at-b.at||(a.kind==='word'?-1:1));
  return events.map(event=>event.kind==='word'?event.text:event.token||'['+(event.kind==='note'?'Text':'Image')+' '+event.number+']').join(' ').replace(/\s+([,.;!?])/g,'$1');
 }
 function nextNumber(text,images=[]){let n=0;for(const match of String(text).matchAll(/\[Image (\d+)\]/g))n=Math.max(n,Number(match[1]));for(const image of images){const match=/^Image (\d+)\.png$/.exec(image.name);if(match)n=Math.max(n,Number(match[1]));}return n+1}
 function draw(ctx,strokes,{now=0,permanent=false,scaleX=1,scaleY=1}={}){
  ctx.save();ctx.scale(scaleX,scaleY);
  for(const stroke of strokes){ctx.globalAlpha=permanent?1:stroke.fadeDuration?Math.max(0,Math.min(1,1-(now-stroke.ended)/stroke.fadeDuration)):opacity(now-stroke.ended);if(ctx.globalAlpha<=0)continue;
   if(stroke.kind==='rectangle'){const r=rectangle(stroke.points[0],stroke.points.at(-1));ctx.save();ctx.fillStyle='rgba(255,133,35,.2)';ctx.strokeStyle='#ff8523';ctx.lineWidth=1;if(stroke.dotted){ctx.setLineDash([1,2]);ctx.lineCap='round'}ctx.fillRect(r.x,r.y,r.width,r.height);ctx.strokeRect(r.x,r.y,r.width,r.height);ctx.restore();continue}
   const line=()=>{ctx.beginPath();const first=stroke.points[0];ctx.moveTo(first.x,first.y);if(stroke.points.length===1)ctx.lineTo(first.x+.1,first.y);else for(const p of stroke.points.slice(1))ctx.lineTo(p.x,p.y);ctx.stroke()};
   ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#ff203c';ctx.shadowColor='#ff1738';ctx.shadowBlur=13;ctx.lineWidth=7;line();ctx.shadowBlur=5;ctx.lineWidth=4;line();ctx.shadowBlur=0;ctx.strokeStyle='#fff7f5';ctx.lineWidth=1.8;line();
  }ctx.restore();
 }
 const api={label,reference,labelPrefix,attachmentType,isLink,convertNoteReferences,rectangle,cropRectangle,opacity,timeline,nextNumber,draw};if(typeof module==='object')module.exports=api;else root.AnnotationModel=api;
})(globalThis);
