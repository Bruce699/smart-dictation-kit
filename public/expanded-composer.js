(function(root){
 const springFrequency=22;
 const floatingComposerMotion={duration:400,easing:'cubic-bezier(0.2, 0.8, 0, 1)'};
 function withinTolerance(key,offset,velocity){
  const tolerance=key==='morph'?.001:.08;
  return Math.abs(offset)<=tolerance && Math.abs(velocity)<=tolerance*10;
 }
 // The composer and attachment tray share a critically damped spring.
 class ComposerSpring{
  constructor(value,update,complete=()=>{},options={}){
   this.value={...value};this.target={...value};this.velocity=Object.fromEntries(Object.keys(value).map(key=>[key,0]));
   this.update=update;this.complete=complete;this.options=options;this.frame=0;
   this.tick=this.tick.bind(this);
  }
  reduced(){return this.options.reduce?.()??!!root.matchMedia?.('(prefers-reduced-motion: reduce)').matches}
  to(target,from){
   const timing=this.options.timing?.();
   if(timing && this.timed && Object.keys(target).every(key=>target[key]===this.target[key])){
    this.update(this.value);return;
   }
   if(from)this.value={...from};
   this.target={...target};
   this.timed=null;
   if(timing && !this.reduced() && Object.keys(target).some(key=>target[key]!==this.value[key])){
    const clock=new Animation(new KeyframeEffect(null,[],{...timing,fill:'both'}));
    this.timed={clock,start:performance.now(),from:{...this.value},duration:timing.duration};
   }
   // On reversal, release the old momentum so the next frame heads toward the new target.
   for(const key of Object.keys(target)){
    if((target[key]-this.value[key])*this.velocity[key]<0)this.velocity[key]=0;
   }
   if(this.reduced()||!root.requestAnimationFrame){this.finish();return;}
   this.update(this.value);
   if(!this.frame){this.time=performance.now();this.frame=root.requestAnimationFrame(this.tick);}
  }
  tick(now){
   if(this.reduced()){this.finish();return;}
   if(this.timed){
    const {clock,start,from,duration}=this.timed;
    const elapsed=Math.max(0,now-start);
    if(elapsed>=duration){this.finish();return;}
    clock.currentTime=elapsed;
    const progress=clock.effect.getComputedTiming().progress;
    for(const key of Object.keys(this.target))this.value[key]=from[key]+(this.target[key]-from[key])*progress;
    this.update(this.value);this.frame=root.requestAnimationFrame(this.tick);return;
   }
   const dt=Math.min(.05,Math.max(0,(now-this.time)/1000));this.time=now;let settled=true;
   for(const key of Object.keys(this.target)){
    const offset=this.value[key]-this.target[key],c=this.velocity[key]+springFrequency*offset,decay=Math.exp(-springFrequency*dt);
    this.value[key]=this.target[key]+(offset+c*dt)*decay;
    this.velocity[key]=(this.velocity[key]-springFrequency*c*dt)*decay;
    if(!withinTolerance(key,this.value[key]-this.target[key],this.velocity[key]))settled=false;
   }
   if(settled){this.finish();return;}
   this.update(this.value);this.frame=root.requestAnimationFrame(this.tick);
  }
  settlesWithin(seconds){
   if(this.timed)return performance.now()-this.timed.start+seconds*1000>=this.timed.duration;
   const decay=Math.exp(-springFrequency*seconds);
   return Object.keys(this.target).every(key=>{
    const offset=this.value[key]-this.target[key];
    const slope=this.velocity[key]+springFrequency*offset;
    return withinTolerance(key,(offset+slope*seconds)*decay,
     (this.velocity[key]-springFrequency*slope*seconds)*decay);
   });
  }
  finish(){
   if(this.frame)root.cancelAnimationFrame?.(this.frame);this.frame=0;
   this.timed=null;
   this.value={...this.target};for(const key of Object.keys(this.velocity))this.velocity[key]=0;
   this.update(this.value);this.complete();
  }
 }
 function draftBlocks(text,images,notes){
  const refs=new Map([...images.map(image=>[AnnotationModel.reference(image),{type:'image',item:image}]),...notes.map(note=>[AnnotationModel.reference(note),{type:'quote',item:note}])]);
  const escaped=[...refs.keys()].sort((a,b)=>b.length-a.length).map(value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  const blocks=[];let at=0;
  const paragraphs=value=>{for(const paragraph of value.split(/\n\s*\n/))if(paragraph.trim())blocks.push({type:'text',text:paragraph.trim()})};
  if(escaped.length)for(const match of text.matchAll(new RegExp(escaped.join('|'),'g'))){paragraphs(text.slice(at,match.index));blocks.push({...refs.get(match[0]),token:match[0]});at=match.index+match[0].length}
  paragraphs(text.slice(at));return blocks;
 }
 class ExpandedComposer{
  constructor(options){
   this.options=options;this.form=options.form;this.expanded=false;this.signature='';
   this.button=document.createElement('button');this.button.type='button';this.button.id='composer-expand';this.button.setAttribute('aria-expanded','false');this.button.setAttribute('aria-controls','composer-document');this.button.setAttribute('aria-label','Expand input');
   this.button.innerHTML='<svg class="composer-tab-shape" viewBox="0 0 96 28" aria-hidden="true"><path d="M0 28C9 28 13 23 13 16C13 7 20 0 29 0H67C76 0 83 7 83 16C83 23 87 28 96 28Z"/></svg><svg class="composer-tab-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="m5 12.5 5-5 5 5"/></svg>';
   this.button.onclick=()=>this.toggle();this.form.prepend(this.button);
   this.document=document.createElement('div');this.document.id='composer-document';this.document.setAttribute('role','textbox');this.document.setAttribute('aria-multiline','true');this.document.setAttribute('aria-label','Expanded draft');this.document.hidden=true;options.inputViewport.before(this.document);
   this.reader=document.createElement('div');this.reader.id='composer-reader';this.reader.hidden=true;this.document.before(this.reader);
   this.rail=document.createElement('nav');this.rail.id='composer-map';this.rail.setAttribute('aria-label','Draft sections');this.reader.append(this.rail,this.document);
   this.jump=document.createElement('button');
   this.jump.type='button';this.jump.className='draft-scroll-end';this.jump.disabled=true;
   this.jump.setAttribute('aria-label','Scroll to bottom of draft');
   this.jump.setAttribute('aria-controls',this.document.id);
   this.jump.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16m-7-7 7 7 7-7"/></svg>';
   this.reader.append(this.jump);
   this.jump.onclick=()=>this.scrollToEnd();
   for(const event of ['wheel','pointerdown','keydown']){
    this.document.addEventListener(event,()=>this.stopEndScroll(),{passive:true});
   }
   this.followBottom=false;
   this.document.addEventListener('scroll',()=>{
    if(!this.expanded)return;
    this.followBottom=this.document.scrollHeight-this.document.clientHeight-this.document.scrollTop<=2;
    this.updateCurrentSection();
   },{passive:true});
   if(window.ResizeObserver){this.readerObserver=new ResizeObserver(()=>{if(this.expanded){this.keepBottom();this.buildMap()}});this.readerObserver.observe(this.document)}
   this.noteObserver=new ResizeObserver(entries=>{
    for(const {target:excerpt} of entries){
     const lineHeight=parseFloat(getComputedStyle(excerpt).lineHeight);
     excerpt.nextElementSibling.hidden=excerpt.scrollHeight<=8*lineHeight+1;
    }
   });
   this.document.addEventListener('load',()=>{this.keepBottom();this.updateCurrentSection()},true);
   document.addEventListener('selectionchange',()=>{
    const selection=getSelection();
    if(this.expanded && selection.rangeCount && this.document.contains(selection.focusNode))
     this.caret=selection.getRangeAt(0).cloneRange();
   });
   this.document.addEventListener('beforeinput',event=>{
    this.originalBlocks=event.inputType.startsWith('insert')?new Set(this.document.children):null;
   });
   this.document.addEventListener('input',()=>{
    // Pasting multiple lines can make the browser clone a paragraph,
    // including its placeholder and its original source separator.
    if(this.originalBlocks)for(const node of this.document.children){
     if(!this.originalBlocks.has(node) && node.dataset.part==='text'){
      node.dataset.before=node.previousSibling?'\n':'';
      node.classList.remove('composer-paragraph-empty');delete node.dataset.placeholder;
     }
    }
    this.originalBlocks=null;
    // Blink uses one extra newline node to paint the caret after a final Enter.
    const selection=getSelection(),focus=selection.focusNode;
    this.editingFiller=focus?.nodeType===Node.TEXT_NODE && focus.data==='\n' && !focus.nextSibling && selection.focusOffset===0 ? focus : null;
    const end=this.document.lastElementChild;
    if(end?.matches('.composer-paragraph-empty:empty') && !end.contains(getSelection().focusNode))end.remove();
    this.commit();this.keepBottom();
   });
   document.addEventListener('keydown',event=>{if(event.key==='Escape'&&this.expanded&&!document.querySelector('#attachment-preview[open]')){event.preventDefault();event.stopImmediatePropagation();this.toggle(false)}},true);
   const collapseOutside = event => {
    if(!this.expanded || document.querySelector('#attachment-preview[open]'))return;
    if(event.target instanceof Element &&
       (this.form.contains(event.target) || event.target.closest('#study-tools, #video-ink')))return;
    this.toggle(false);
   };
   document.addEventListener('click',collapseOutside,true);
   window.addEventListener('kit-project-click',collapseOutside);
   window.addEventListener('resize',()=>{
    if(this.expanded||this.geometry?.frame)this.morph(this.expanded);
    else{this.options.sizeInput();this.updateAvailability()}
   });
   this.updateAvailability();
  }
  keepBottom(){
   if(this.expanded && this.followBottom)this.document.scrollTop=this.document.scrollHeight;
  }
  updateAvailability(){
   const input=this.options.input;
   const targetHeight=Number(input.dataset.targetHeight)||input.clientHeight;
   const available=this.expanded||!!input.value.trim()&&input.scrollHeight>targetHeight+2;
   this.button.classList.toggle('is-available',available);this.button.disabled=!available;this.button.setAttribute('aria-hidden',String(!available));
  }
  setMapSettings(settings){
   const ranges={density:[.5,2,1],textWidth:[4,24,12],markerWidth:[8,36,19],thickness:[.5,3,1],x:[-16,24,0],y:[0,240,0]},values={};
   for(const [key,[min,max,fallback]] of Object.entries(ranges)){const value=Number(settings?.[key]);values[key]=Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback}
   const style=this.reader.style;style.setProperty('--map-row-height',11/values.density+'px');style.setProperty('--map-text-width',values.textWidth+'px');style.setProperty('--map-marker-width',values.markerWidth+'px');style.setProperty('--map-thickness',values.thickness+'px');style.setProperty('--map-x',values.x+'px');style.setProperty('--map-y',values.y+'px');style.setProperty('--map-slot',Math.max(values.textWidth,values.markerWidth)+8+Math.max(0,values.x)+'px');this.updateCurrentSection();
  }
  targetRect(){
   const panel=this.form.closest('#chat-panel').getBoundingClientRect(),toolbar=document.querySelector('.toolbar')?.getBoundingClientRect();
   const style=getComputedStyle(this.form),inset=parseFloat(style.getPropertyValue('--la-sidebar-inset'))||24;
   // The tab protrudes above the form. Keep its visible top 24px inside the
   // sidebar viewport, accounting for its offset and the form's border.
   const tabOffset=(parseFloat(getComputedStyle(this.button).top)||0)+(parseFloat(style.borderTopWidth)||0);
   const top=Math.max(inset,toolbar?.bottom||0)-tabOffset;
   // Expanded glass reaches the iframe edge; the panel's bottom inset belongs
   // only to the compact composer.
   const viewportHeight=this.form.ownerDocument.defaultView.innerHeight;
   const workspace=this.form.closest('[data-sidebar-collapsed]');
   if(workspace){
    const edge=parseFloat(style.getPropertyValue('--workspace-control-inset'))||0;
    const height=Math.max(0,Math.min(viewportHeight*.65,viewportHeight-2*edge)+tabOffset);
    const dockedTop=workspace.dataset.composerAnchor?.startsWith('top-');
    return {left:panel.left,top:dockedTop?edge-tabOffset:viewportHeight-edge-height,width:panel.width,height};
   }
   return {left:panel.left,top,width:panel.width,height:Math.max(0,viewportHeight-top)};
  }
  place(rect){
   // Removing the form from flow changes the containing panel's height and top.
   this.form.classList.add('composer-floating');
   const panel=this.form.closest('#chat-panel').getBoundingClientRect();
   Object.assign(this.form.style,{left:rect.left-panel.left+'px',top:rect.top-panel.top+'px',width:rect.width+'px',height:rect.height+'px'});
  }
  clearPosition(){this.form.classList.remove('composer-floating');for(const key of ['left','top','width','height','paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius'])this.form.style[key]=''}
  appearance(rect=this.form.getBoundingClientRect()){
   const style=getComputedStyle(this.form),values={left:rect.left,top:rect.top,width:rect.width,height:rect.height};
   for(const key of ['paddingTop','paddingRight','paddingBottom','paddingLeft'])values[key]=parseFloat(style[key])||0;
   for(const key of ['borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius'])values[key]=Math.min(parseFloat(style[key])||0,rect.width/2,rect.height/2);
   return values;
  }
  toggle(value=!this.expanded){
   if(value===this.expanded)return;
   this.options.hideTooltip();this.morph(value);this.options.onToggle?.(value);
  }
  compactScrollAnchor(){
   const field=this.document;
   if(field.scrollHeight-field.clientHeight-field.scrollTop<=2)return Infinity;
   const top=field.getBoundingClientRect().top;
   const block=[...field.querySelectorAll('[data-part]')].find(node=>node.getBoundingClientRect().bottom>top+1);
   if(!block)return 0;
   const prefix=document.createRange();
   prefix.selectNodeContents(field);
   const bounds=block.getBoundingClientRect();
   const lineStart=document.caretRangeFromPoint?.(bounds.left+1,Math.max(bounds.top,top)+3);
   if(block.dataset.part==='text' && lineStart && block.contains(lineStart.startContainer)){
    prefix.setEnd(lineStart.startContainer,lineStart.startOffset);
   }else prefix.setEndBefore(block);
   return this.draftText(prefix.cloneContents()).length;
  }
  morph(value){
   const before=this.appearance(),progress=this.geometry?.value.morph??(this.expanded?1:0),changing=value!==this.expanded;
   if(changing){
    this.collapseAnchor=value?undefined:this.compactScrollAnchor();
    this.reader.removeAttribute('data-reveal-scroll-cue');
   }
   if(!value)this.stopEndScroll();
   this.expanded=value;this.form.classList.toggle('composer-expanded',value);this.button.setAttribute('aria-expanded',String(value));this.button.setAttribute('aria-label',value?'Collapse input':'Expand input');this.document.hidden=!value;this.reader.hidden=!value;
   const inputViewport=this.options.inputViewport;
   this.reader.style.width='';inputViewport.style.width='';
   this.clearPosition();this.options.sizeInput(false,true);if(value&&changing)this.refresh(true);
   const read=()=>{
    if(value)return this.appearance(this.targetRect());
    const bounds=this.form.getBoundingClientRect();
    const workspace=this.form.closest('[data-sidebar-collapsed]');
    if(workspace){
     const fromTop=workspace.dataset.composerAnchor?.startsWith('top-');
     const style=getComputedStyle(this.form);
     const border=parseFloat(fromTop?style.borderTopWidth:style.borderBottomWidth)||0;
     for(const [element, key] of [[inputViewport,'text'],[this.form.querySelector('.study-capture-shelf'),'tray']]){
      const rect=element.getBoundingClientRect();
      const inset=fromTop?rect.top-bounds.top:bounds.bottom-rect.bottom;
      this.form.style.setProperty('--compact-'+key+'-inset',inset-border+'px');
     }
    }
    return this.appearance(bounds);
   };
   const after={...(!value&&this.options.measureCompact?this.options.measureCompact(read):read()),morph:value?1:0};
   const textSurface=value?this.reader:inputViewport;
   const border=getComputedStyle(this.form);
   // Let the shell resize around text that is already wrapped at its destination width.
   const textWidth=after.width-after.paddingLeft-after.paddingRight
    -parseFloat(border.borderLeftWidth)-parseFloat(border.borderRightWidth);
   textSurface.style.width=Math.max(0,textWidth)+'px';
   if(changing){
    this.textTransition?.cancel();
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
     const timing=this.form.closest('[data-sidebar-collapsed]')?floatingComposerMotion:{duration:135,easing:'cubic-bezier(.2,.8,0,1)'};
     this.textTransition=textSurface.animate(
      [{opacity:.55,filter:'blur(1.25px)'},{opacity:1,filter:'blur(0px)'}],
      timing
     );
    }
   }
   if(!this.geometry)this.geometry=new ComposerSpring({...before,morph:progress},values=>{
    this.place(values);
    for(const [key,number] of Object.entries(values))if(key!=='morph'&&!['left','top','width','height'].includes(key))this.form.style[key]=number+'px';
    const p=Math.max(0,Math.min(1,values.morph));this.form.style.setProperty('--composer-morph',String(p));
    if(this.expanded && !this.reader.hasAttribute('data-reveal-scroll-cue') && this.geometry.settlesWithin(.2)){
     this.reader.setAttribute('data-reveal-scroll-cue','');
    }
   },()=>{
    this.form.classList.remove('composer-morphing');
    this.reader.style.width='';inputViewport.style.width='';
    if(!this.expanded){
     this.clearPosition();
     if(this.collapseAnchor!==undefined){
      window.refreshCompactReferences(this.collapseAnchor);
      this.collapseAnchor=undefined;
     }
    }
   },{timing:()=>this.form.closest('[data-sidebar-collapsed]')?floatingComposerMotion:null});
   this.form.classList.add('composer-morphing');this.geometry.to(after,{...before,morph:progress});this.updateAvailability();
   if(this.collapseAnchor!==undefined)window.refreshCompactReferences(this.collapseAnchor);
  }
  refresh(force=false){
   this.updateAvailability();
   if(!this.expanded||this.committing)return;
   const images=this.options.images(),notes=this.options.notes(),recording=this.options.recording(),text=this.options.text();
   const signature=JSON.stringify([text,images.map(i=>[i.id,i.kind]),notes,recording]);if(!force&&signature===this.signature)return;this.signature=signature;
   this.inlineItems=new Map([...images,...notes].map(item=>[AnnotationModel.reference(item),item]));
   this.noteObserver.disconnect();
   const scroll=this.document.scrollTop;this.caret=null;this.document.contentEditable=recording?'false':'plaintext-only';this.document.replaceChildren();let group=null;
   const editable=text=>{const p=document.createElement('div');p.className='composer-paragraph';p.dataset.part='text';p.textContent=text;return p};
   const remove=(item,label)=>{const button=document.createElement('button');button.type='button';button.className='composer-inline-remove';button.setAttribute('aria-label','Remove '+label);button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14m0-14L5 19"/></svg>';button.onclick=()=>this.options.remove(item,button.parentElement.querySelector('.study-capture-image')||button.parentElement);return button};
   let sourceOffset=0;
   for(const block of draftBlocks(text,images,notes)){
    const value=block.token??block.text;
    const start=text.indexOf(value,sourceOffset);
    const before=text.slice(sourceOffset,start);
    sourceOffset=start+value.length;
    if(block.type==='image'){
     if(!group){group=document.createElement('div');group.className='composer-image-group';group.contentEditable='false';this.document.append(group)}
     const figure=document.createElement('figure');figure.dataset.part='reference';figure.dataset.token=block.token;figure.dataset.before=before;figure.dataset.mapKind=block.item.kind==='laser'?'laser':'rectangle';figure.dataset.mapLabel=AnnotationModel.label(block.item);figure.dataset.imageLabel=figure.dataset.mapLabel;
     const image=this.options.image(block.item);
     figure.append(image,remove(block.item,figure.dataset.imageLabel));group.append(figure);
    }else{
     group=null;
     if(block.type==='text'){const p=editable(block.text);p.dataset.before=before;this.document.append(p)}
     else {
      const note=block.item, title=AnnotationModel.label(note);
      const quote=document.createElement('blockquote');
      quote.contentEditable='false';
      Object.assign(quote.dataset,{
       part:'reference',token:block.token,before,mapKind:'note',mapLabel:title,
       kind:'note',imageId:note.id,
      });
      quote.previewText=()=>note.text;
      const preview=document.createElement('button');
      preview.type='button';
      preview.className='composer-note-preview';
      preview.setAttribute('aria-label','Preview '+title);
      preview.setAttribute('aria-haspopup','dialog');
      preview.onclick=()=>window.openAttachmentPreview(quote);
      const excerpt=document.createElement('span');
      excerpt.textContent=note.text;
      const readMore=document.createElement('span');
      readMore.className='composer-note-more';
      readMore.textContent='Read more';
      readMore.hidden=true;
      preview.append(excerpt,readMore);
      this.noteObserver.observe(excerpt);
      quote.append(preview,remove(note,title));
      this.document.append(quote);
     }
    }
   }
   const trailing=text.slice(sourceOffset);
   const last=this.document.lastElementChild;
   if(last?.matches('.composer-paragraph'))last.append(trailing);
   if(!recording){const end=editable('');end.dataset.before=last?'\n\n':'';end.classList.add('composer-paragraph-empty');end.setAttribute('data-placeholder',this.document.children.length?'Continue writing…':this.options.input.placeholder);this.document.append(end)}
   this.renderedTokens=this.tokensInDocument();
   this.document.scrollTop=scroll;this.keepBottom();this.buildMap();
  }
  buildMap(){
   if(!this.expanded)return;
   const previousScroll=this.rail.scrollTop;this.rail.replaceChildren();this.mapEntries=[];let paragraph=0;
   for(const target of this.document.querySelectorAll('[data-part]')){
    if(target.dataset.part==='text'&&!target.textContent.trim())continue;
    const kind=target.dataset.mapKind||'text',lineHeight=parseFloat(getComputedStyle(target).lineHeight)||23;
    const count=kind==='text'?Math.max(1,Math.ceil(target.getBoundingClientRect().height/lineHeight)):1;
    if(kind==='text')paragraph++;
    for(let line=0;line<count;line++){
     const button=document.createElement('button');button.type='button';button.className='composer-map-mark';button.dataset.kind=kind;
     button.setAttribute('aria-label',kind==='text'?'Jump to paragraph '+paragraph+', line '+(line+1):'Jump to '+target.dataset.mapLabel);
     button.setAttribute('aria-controls','composer-document');button.append(document.createElement('span'));
     const entry={button,target,offset:line*lineHeight};this.mapEntries.push(entry);this.rail.append(button);
     button.onclick=()=>this.jumpToSection(entry);
     if(kind!=='text'){
      const hover=()=>this.waveMap(button);button.addEventListener('pointerenter',hover);button.addEventListener('focus',hover);
      button.addEventListener('pointerleave',()=>this.waveMap(null));button.addEventListener('blur',()=>this.waveMap(null));
     }
    }
   }
   this.rail.scrollTop=previousScroll;this.updateCurrentSection();
  }
  waveMap(button){
   const entries=this.mapEntries||[],at=entries.findIndex(entry=>entry.button===button);
   entries.forEach((entry,index)=>{const distance=at<0?Infinity:Math.abs(index-at);entry.button.style.setProperty('--map-stretch',distance===0?'8px':distance===1?'5px':distance===2?'2px':'0px')});
  }
  sectionTop(entry){return entry.target.getBoundingClientRect().top-this.document.getBoundingClientRect().top+this.document.scrollTop+entry.offset}
  jumpToSection(entry){
   this.document.scrollTo({top:Math.max(0,this.sectionTop(entry)-8),behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  stopEndScroll(){
   cancelAnimationFrame(this.endScrollFrame);
   this.reader.removeAttribute('data-scrolling-to-end');
  }
  scrollToEnd(){
   this.stopEndScroll();
   const field=this.document,start=field.scrollTop;
   const duration=parseFloat(getComputedStyle(this.reader).getPropertyValue('--draft-scroll-duration'))||400;
   if(matchMedia('(prefers-reduced-motion: reduce)').matches){field.scrollTop=field.scrollHeight;return}
   const clock=new Animation(new KeyframeEffect(null,[],{duration,easing:'cubic-bezier(0.2, 0.8, 0, 1)',fill:'both'}));
   this.reader.setAttribute('data-scrolling-to-end','');
   const began=performance.now();
   const step=now=>{
    clock.currentTime=Math.min(duration,now-began);
    const p=clock.effect.getComputedTiming().progress;
    field.scrollTop=start+(field.scrollHeight-field.clientHeight-start)*p;
    if(clock.currentTime<duration)this.endScrollFrame=requestAnimationFrame(step);
    else {this.updateCurrentSection();this.stopEndScroll()}
   };
   this.endScrollFrame=requestAnimationFrame(step);
  }
  updateCurrentSection(){
   const field=this.document;
   const more=this.expanded && field.scrollHeight-field.clientHeight-field.scrollTop>1;
   this.reader.toggleAttribute('data-more-below',more);
   this.jump.disabled=!more;
   field.toggleAttribute('data-overflow-top',field.scrollTop>1);
   field.toggleAttribute('data-overflow-bottom',field.scrollTop+field.clientHeight<field.scrollHeight-1);
   const entries=this.mapEntries||[];if(!entries.length)return;
   const at=this.document.scrollTop+12;let active=entries[0];
   for(const entry of entries){if(this.sectionTop(entry)<=at)active=entry;entry.button.removeAttribute('aria-current')}
   active.button.setAttribute('aria-current','location');
   const b=active.button,r=this.rail;if(b.offsetTop<r.scrollTop+16)r.scrollTop=Math.max(0,b.offsetTop-16);else if(b.offsetTop+b.offsetHeight>r.scrollTop+r.clientHeight-16)r.scrollTop=b.offsetTop+b.offsetHeight-r.clientHeight+16;
  }
  // Keep the exact separators from the compact draft. Spacing between the
  // rendered blocks belongs to the layout and must not rewrite the text.
  draftText(container){
   let text='';
   for(const node of container.childNodes){
    if(node.nodeType===Node.TEXT_NODE){
     if(node!==this.editingFiller)text+=node.data;
     continue;
    }
    if(node.nodeType!==Node.ELEMENT_NODE)continue;
    if(node.classList.contains('composer-image-group')){text+=this.draftText(node);continue}
    if(node.classList.contains('composer-paragraph-empty')&&!node.textContent)continue;
    const prefix=node.dataset.before??(text?'\n':'');
    if(node.dataset.part==='reference'){text+=prefix+node.dataset.token;continue}
    if(node.tagName==='BR'){if(node.previousSibling||node.nextSibling)text+='\n';continue}
    text+=prefix+this.draftText(node);
   }
   return text;
  }
  insertionOffset(edge='end'){
   const field=this.document,selection=getSelection();
   const range=selection.rangeCount && field.contains(selection.focusNode)?selection.getRangeAt(0):this.caret;
   if(!range || !field.contains(range.endContainer))return this.draftText(field).length;
   const left=document.createRange();
   left.selectNodeContents(field);
   left.setEnd(range[edge+'Container'],range[edge+'Offset']);
   return this.draftText(left.cloneContents()).length;
  }
  insertCapture(item,replaceSelection=false){
   const field=this.document,selection=getSelection();
   const offset=this.insertionOffset(),draft=this.draftText(field);
   const token=AnnotationModel.reference(item);
   const start=replaceSelection?this.insertionOffset('start'):offset;
   const text=[draft.slice(0,start),token,draft.slice(offset)].filter(Boolean).join('\n\n');
   this.options.change(text);
   this.refresh();
   const block=[...field.querySelectorAll('[data-token]')].find(el=>el.dataset.token===token);
   if(!block)return;
   const group=block.closest('.composer-image-group')||block;
   let next=group.nextElementSibling;
   // Consecutive captures share a grid. Split it at the caret for continued typing.
   if(group!==block&&block.nextElementSibling){
    const tail=group.cloneNode(false);
    while(block.nextElementSibling)tail.append(block.nextElementSibling);
    group.after(tail);next=tail;
   }
   if(!next?.matches('.composer-paragraph')){
    const paragraph=document.createElement('div');paragraph.className='composer-paragraph';
    paragraph.dataset.part='text';group.after(paragraph);next=paragraph;
   }
   field.focus({preventScroll:true});
   const caret=document.createRange();caret.selectNodeContents(next);caret.collapse(true);
   selection.removeAllRanges();selection.addRange(caret);this.caret=caret.cloneRange();
   next.scrollIntoView({block:'nearest'});this.keepBottom();
  }
  tokensInDocument(){
   return new Set(Array.from(this.document.querySelectorAll('[data-token]'),el=>el.dataset.token));
  }
  commit(){
   if(this.options.recording())return;
   const text=this.draftText(this.document);
   const tokens=this.tokensInDocument();
   const removed=[],restored=[];
   for(const [token,item] of this.inlineItems){
    if(this.renderedTokens.has(token) && !tokens.has(token))removed.push(item);
    if(tokens.has(token) && !this.renderedTokens.has(token))restored.push(item);
   }
   this.renderedTokens=tokens;
   this.committing=true;
   try{this.options.change(text,removed,restored)}finally{this.committing=false}
   this.signature=JSON.stringify([this.options.text(),this.options.images().map(i=>[i.id,i.kind]),this.options.notes(),this.options.recording()]);
   this.buildMap();
  }
 }
 if(typeof module==='object')module.exports={draftBlocks,ComposerSpring};else{root.ExpandedComposer=ExpandedComposer;root.ComposerSpring=ComposerSpring;root.floatingComposerMotion=floatingComposerMotion;}
})(globalThis);
