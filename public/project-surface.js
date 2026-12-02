(() => {
  const { preview, project } = window.smartDictationKit;
  const frame = document.createElement('iframe');
  frame.className = 'website-local-frame';
  frame.title = 'Local project';
  frame.sandbox = 'allow-scripts allow-same-origin allow-forms allow-modals allow-downloads';
  const canvasRegion = document.querySelector('#video-canvas');
  canvasRegion.prepend(frame);
  const status = canvasRegion.querySelector('.project-preview-status');
  const message = status.querySelector('[role="status"]');
  const actions = status.querySelector('.project-preview-actions');
  const retry = actions.querySelector('button');
  const openProject = actions.querySelector('a');
  openProject.href = project.url;
  let loadingTimer, ready = false;
  function reportFailure(reason) {
    ready = false;
    clearTimeout(loadingTimer);
    status.hidden = false;
    message.textContent = reason;
    message.classList.remove('progress-shimmer');
    actions.hidden = false;
  }
  function loadProject() {
    ready = false;
    clearTimeout(loadingTimer);
    status.hidden = false;
    message.textContent = 'Loading local project…';
    message.classList.add('progress-shimmer');
    actions.hidden = true;
    loadingTimer = setTimeout(() => reportFailure('The project preview hasn’t finished loading.'), 12000);
    frame.src = preview.url;
  }
  retry.addEventListener('click', loadProject);
  addEventListener('smart-dictation-preview-recovered', loadProject);

  const captures = new Map();
  const send = message => frame.contentWindow.postMessage(message, preview.origin);
  function dispatchCapture(id, entry) {
    if (ready && !entry.sent) {
      entry.sent = true;
      send({type:'kit-capture', id, scale:entry.scale});
    }
  }
  const sendTheme = () => send({type: 'kit-theme', theme: document.documentElement.dataset.workspaceTheme});
  addEventListener('smart-dictation-theme', sendTheme);
  function finish(id, bitmap) {
    const entry = captures.get(id);
    if (!entry) { bitmap?.close(); return; }
    clearTimeout(entry.timer);
    captures.delete(id);
    entry.copied();
    if (!bitmap) { entry.reject(new Error('The local page could not be captured.')); return; }
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    bitmap.close();
    entry.resolve(canvas);
  }
  addEventListener('message', event => {
    if (event.source !== frame.contentWindow || event.origin !== preview.origin) return;
    const { type, id, bitmap, status: errorStatus, path: assetPath } = event.data ?? {};
    if (type === 'kit-project-loading') {
      ready = false;
      for (const entry of captures.values()) if (!entry.hasCopy) entry.sent = false;
    }
    if (type === 'kit-project-ready') {
      ready = true;
      sendTheme();
      clearTimeout(loadingTimer);
      status.hidden = true;
      for (const [id, entry] of captures) dispatchCapture(id, entry);
    }
    if (type === 'kit-project-error') {
      const reason = errorStatus === 504 ? 'The local project did not respond in time.'
        : errorStatus === 502 ? 'The local project is unavailable. Check its dev server.'
        : errorStatus === 'asset' && typeof assetPath === 'string' ? 'Project asset failed to load: ' + assetPath.slice(0, 180)
        : errorStatus === 'module' ? 'The project’s JavaScript could not load. Check the dev server output.'
        : 'The local project returned HTTP ' + errorStatus + '.';
      reportFailure(reason);
    }
    if (type === 'kit-toggle-theme') window.toggleSmartDictationTheme();
    if (type === 'kit-project-click') dispatchEvent(new Event('kit-project-click'));
    if (type === 'kit-copied') {
      const entry = captures.get(id);
      if (entry) { entry.hasCopy = true; entry.copied(); }
    }
    if (type === 'kit-image') finish(id, bitmap);
    if (type === 'kit-capture-failed') finish(id);
  });
  loadProject();
  window.workspaceLocalSite = {
    capturePending: () => captures.size > 0,
    snapshot(scale) {
      const id = crypto.randomUUID();
      const { promise: copied, resolve: markCopied } = Promise.withResolvers();
      const { promise: image, resolve, reject } = Promise.withResolvers();
      const timer = setTimeout(() => finish(id), 10000);
      const entry = {copied:markCopied,resolve,reject,timer,scale};
      captures.set(id, entry);
      dispatchCapture(id, entry);
      return { copied, image };
    },
    forwardWheel(event) {
      const bounds = frame.getBoundingClientRect();
      const { clientX, clientY, deltaX, deltaY, deltaMode, shiftKey, altKey } = event;
      send({ type: 'kit-scroll', x: clientX - bounds.left, y: clientY - bounds.top,
        deltaX, deltaY, deltaMode, shiftKey, altKey });
    },
  };
})();
