(() => {
  const { preview } = window.smartDictationKit;
  const frame = document.createElement('iframe');
  frame.className = 'website-local-frame';
  frame.title = 'Local project';
  frame.src = preview.url;
  frame.sandbox = 'allow-scripts allow-same-origin allow-forms allow-modals allow-downloads';
  document.querySelector('#video-canvas').prepend(frame);

  const captures = new Map();
  const send = message => frame.contentWindow.postMessage(message, preview.origin);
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
    const { type, id, bitmap } = event.data ?? {};
    if (type === 'kit-toggle-theme') window.toggleSmartDictationTheme();
    if (type === 'kit-copied') captures.get(id)?.copied();
    if (type === 'kit-image') finish(id, bitmap);
    if (type === 'kit-capture-failed') finish(id);
  });
  window.workspaceLocalSite = {
    snapshot(scale) {
      const id = crypto.randomUUID();
      const { promise: copied, resolve: markCopied } = Promise.withResolvers();
      const { promise: image, resolve, reject } = Promise.withResolvers();
      const timer = setTimeout(() => finish(id), 10000);
      captures.set(id, { copied: markCopied, resolve, reject, timer });
      send({ type: 'kit-capture', id, scale });
      return { copied, image };
    },
    scrollAt(clientX, clientY, left, top) {
      const bounds = frame.getBoundingClientRect();
      send({ type: 'kit-scroll', x: clientX - bounds.left, y: clientY - bounds.top, left, top });
    },
  };
})();
