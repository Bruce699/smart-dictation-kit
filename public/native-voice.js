(() => {
  const { linked, voiceAvailable, project } = window.smartDictationKit;
  window.studyModel = { id: project.id, layout: 'current', text: '', images: [], notes: [], messages: [] };
  let historyTimer, reading=false;
  const publish = detail => dispatchEvent(new CustomEvent('original-chat-history', { detail }));
  async function refreshHistory() {
    clearTimeout(historyTimer);
    if (!linked || reading || document.hidden) return;
    reading=true;
    try { publish(await request('/api/chat-history')); }
    catch { publish({ error: 'Chat connection interrupted. Reconnecting…' }); }
    finally { reading=false; historyTimer=setTimeout(refreshHistory,2500); }
  }
  async function submissionPayload(draft) {
    const uploads=draft.images.filter(item=>item.kind==='video'||item.kind==='file');
    if(!uploads.length)return draft;
    let encodedLength=0;
    for(const item of draft.images){
      if(uploads.includes(item)){
        if(!(item.file instanceof Blob))throw Error('The original upload is unavailable: '+item.name);
        encodedLength+=4*Math.ceil(item.file.size/3);
      }else encodedLength+=item.data?.length||0;
    }
    if(encodedLength>=48*1024*1024)throw Error('Submission exceeds 48 MB encoded. Remove a file and try again.');
    const images=[];
    for(const item of draft.images){
      if(!uploads.includes(item)){images.push(item);continue}
      const {file,data,...metadata}=item;
      const encoded=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.slice(reader.result.indexOf(',')+1));
        reader.onerror=()=>reject(Error('Could not read '+metadata.name));
        reader.readAsDataURL(file);
      });
      images.push({...metadata,fileBase64:encoded,mediaType:file.type||'application/octet-stream'});
    }
    return {...draft,images};
  }
  window.LiveAnnotationHost = {
    includeAttachmentData: true,
    async submit(draft) {
      const receipt = await request('/api/submissions', await submissionPayload(draft));
      if (receipt.status === 'failed') await request('/api/retry', {id:receipt.id});
      if (linked) { publish({loading:true}); refreshHistory(); }
      return receipt;
    },
  };
  addEventListener('DOMContentLoaded', refreshHistory);
  document.addEventListener('visibilitychange', refreshHistory);

  const token = document.querySelector('meta[name="study-voice-token"]').content;
  const dispatch = detail => dispatchEvent(new CustomEvent('voice-demo-to-composer', { detail }));
  let session;
  const emit = (id, event) => dispatch({ type: 'study-voice-event', event: { id, ...event } });

  const api=(path,body)=>request('/api/voice/'+path,body);
  async function request(path, body) {
    const response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: { 'X-Study-Token': token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(path.startsWith('/api/voice/')?5000:30000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The local kit service is unavailable.');
    return result;
  }

  function release(current) {
    clearTimeout(current.timer);
    if (session === current) session = null;
  }

  function fail(current, error) {
    if (session !== current) return;
    emit(current.id, { type: 'error', message: error.message });
    emit(current.id, { type: 'done', words: [] });
    release(current);
  }

  async function poll(current) {
    try {
      const { events, done } = await api('events?id=' + encodeURIComponent(current.id) + '&after=' + current.after);
      if (session !== current) return;
      for (const event of events) {
        current.after = event.seq;
        emit(current.id, event);
      }
      if (done) release(current);
      else current.timer = setTimeout(() => poll(current), 80);
    } catch (error) {
      api('stop', { id: current.id, cancel: true }).catch(() => {});
      fail(current, error);
    }
  }

  addEventListener('voice-demo-from-composer', async ({ detail }) => {
    if (detail.type === 'study-voice-hello') {
      dispatch({ type: 'study-voice-capability', available: voiceAvailable });
      return;
    }
    if (detail.type !== 'study-voice-command') return;
    const { id, command, locale } = detail;
    if (command === 'start') {
      if (session) {
        const previous = session;
        await previous.starting.catch(() => {});
        if (session === previous) {
          emit(id, { type: 'error', message: 'The previous dictation is still finishing. Try again in a moment.' });
          emit(id, { type: 'done', words: [] });
          return;
        }
      }
      const current = { id, after: 0 };
      session = current;
      try {
        current.starting = api('start', { id, locale });
        await current.starting;
        if (session === current) poll(current);
      } catch (error) { fail(current, error); }
    } else if (session?.id === id && (command === 'stop' || command === 'cancel')) {
      const current = session;
      try {
        await current.starting;
        await api('stop', { id, cancel: command === 'cancel' });
      } catch (error) { fail(current, error); }
    }
  });

  addEventListener('pagehide', () => {
    if (!session) return;
    fetch('/api/voice/stop', {
      method: 'POST', headers: { 'X-Study-Token': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: session.id, cancel: true }), keepalive: true,
    }).catch(() => {});
  });
})();
