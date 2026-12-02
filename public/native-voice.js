(() => {
  const { linked, voiceAvailable, project, preview, macScreenshotUpdates } = window.smartDictationKit;
  const tokenMeta = document.querySelector('meta[name="study-voice-token"]');
  let refreshingSession;

  function refreshSession() {
    if (!refreshingSession) refreshingSession = (async () => {
      const response = await fetch('/', {cache:'no-store', signal:AbortSignal.timeout(5000)});
      if (!response.ok) return;
      const bootstrap = document.createElement('template');
      bootstrap.innerHTML = await response.text();
      const nextToken = bootstrap.content.querySelector('meta[name="study-voice-token"]')?.content;
      const script = [...bootstrap.content.querySelectorAll('script')].find(item => item.textContent.startsWith('window.smartDictationKit='));
      if (!nextToken || !script) return;
      const config = JSON.parse(script.textContent.slice('window.smartDictationKit='.length));
      if (config.project.id !== project.id || config.linked !== linked) return;
      tokenMeta.content = nextToken;
      if (preview.url !== config.preview.url) {
        Object.assign(preview, config.preview);
        dispatchEvent(new Event('smart-dictation-preview-recovered'));
      }
    })().finally(() => { refreshingSession = undefined; });
    return refreshingSession;
  }

  // Retry only an explicit pre-handler rejection. A dropped response can
  // mean the original request already reached the service.
  async function kitFetch(path, options = {}) {
    const token = tokenMeta.content;
    const send = token => {
      const headers = new Headers(options.headers);
      headers.set('X-Study-Token', token);
      return fetch(path, {...options, headers});
    };
    const response = await send(token);
    if (response.status !== 403 || (await response.clone().json().catch(() => null))?.error !== 'Invalid local session') return response;
    if (tokenMeta.content === token) await refreshSession();
    return tokenMeta.content === token ? response : send(tokenMeta.content);
  }
  window.kitFetch = kitFetch;
  window.studyModel = { id: project.id, layout: 'current', text: '', images: [], notes: [], messages: [] };
  let historyTimer, reading=false, awaitingSubmission;
  const publish = detail => dispatchEvent(new CustomEvent('original-chat-history', { detail }));
  async function refreshHistory() {
    clearTimeout(historyTimer);
    if (!linked || reading || document.hidden) return;
    reading=true;
    try {
      const history = await request('/api/chat-history');
      if (awaitingSubmission && !history.prompts.some(prompt => prompt.id === awaitingSubmission)) {
        publish({...history, loading:true, error:''});
      } else {
        awaitingSubmission = undefined;
        publish(history);
      }
    }
    catch { publish({ error: 'Chat connection interrupted. Reconnecting…' }); }
    finally { reading=false; historyTimer=setTimeout(refreshHistory,2500); }
  }
  async function submissionPayload(draft) {
    const images = [];
    for (const item of draft.images) {
      const { file, data, ...metadata } = item;
      if (item.kind === 'mac-screenshot') {
        images.push(metadata);
        continue;
      }
      const isFile = item.kind === 'video' || item.kind === 'file';
      const blob = isFile || file?.type === 'image/png' ? file : data && await (await fetch(data)).blob();
      if (!(blob instanceof Blob)) throw Error('The attachment is unavailable: ' + item.name);
      const query = new URLSearchParams({ draft: draft.id, id: item.id });
      const response = await kitFetch('/api/attachment?' + query, {
        method: 'PUT', body: blob, signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw Error((await response.json()).error || 'Could not upload ' + item.name);
      images.push({ ...metadata, staged: true, ...(isFile && {mediaType: file.type || 'application/octet-stream'}) });
    }
    return { ...draft, images };
  }
  window.LiveAnnotationHost = {
    includeAttachmentData: true,
    linked,
    async submit(draft) {
      const receipt = await request('/api/submissions', await submissionPayload(draft));
      if (receipt.status === 'failed') await request('/api/retry', {id:receipt.id});
      if (linked) {
        awaitingSubmission = receipt.id;
        publish({loading:true});
        refreshHistory();
      }
      return receipt;
    },
  };
  addEventListener('DOMContentLoaded', refreshHistory);
  document.addEventListener('visibilitychange', refreshHistory);

  const dispatch = detail => dispatchEvent(new CustomEvent('voice-demo-to-composer', { detail }));
  let session;
  const emit = (id, event) => dispatch({ type: 'study-voice-event', event: { id, ...event } });

  const api=(path,body)=>request('/api/voice/'+path,body);
  async function request(path, body) {
    const response = await kitFetch(path, {
      method: body ? 'POST' : 'GET',
      headers: body ? {'Content-Type':'application/json'} : undefined,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(path.startsWith('/api/voice/')?5000:30000),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The local kit service is unavailable.');
    return result;
  }

  async function followMacScreenshots() {
    let revision = '';
    const imported = new Set();
    while (true) {
      try {
        const response = await kitFetch('/api/mac-screenshots/updates?after=' + encodeURIComponent(revision), {
          signal: AbortSignal.timeout(22000),
        });
        if (!response.ok) throw Error('Screenshot updates are unavailable.');
        const update = await response.json();
        revision = update.revision;
        const captures = update.screenshots.filter(({ id }) => !imported.has(id));
        // A burst of screenshots can fetch concurrently. Insert them in capture order.
        const downloads = captures.map(async screenshot => {
          const response = await kitFetch('/api/mac-screenshot?id=' + encodeURIComponent(screenshot.id), {
            signal: AbortSignal.timeout(12000),
          });
          if (!response.ok) throw Error('Could not read the captured image.');
          return { ...screenshot, data: URL.createObjectURL(await response.blob()) };
        });
        let retry = false;
        const ready = downloads.map(download => download.catch(() => null));
        for (const download of ready) {
          const screenshot = await download;
          if (!screenshot) { retry = true; continue; }
          imported.add(screenshot.id);
          dispatchEvent(new CustomEvent('smart-dictation-mac-screenshot', { detail: screenshot }));
        }
        if (update.error) document.querySelector('#chat-activity').textContent = update.error;
        if (retry) {
          revision = '';
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      } catch {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
  }
  if (macScreenshotUpdates) addEventListener('DOMContentLoaded', followMacScreenshots, { once: true });
  addEventListener('smart-dictation-remove-mac-screenshot', ({ detail: id }) => {
    request('/api/mac-screenshots/presented', { ids: [id] }).catch(() => {});
  });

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
      method: 'POST', headers: { 'X-Study-Token': tokenMeta.content, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: session.id, cancel: true }), keepalive: true,
    }).catch(() => {});
  });
})();
