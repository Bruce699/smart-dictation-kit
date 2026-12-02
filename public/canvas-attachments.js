(() => {
  const picker = document.querySelector('#chat-image-picker');
  const images = new Map();

  window.createPreviewId = () => crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join('-');
  const send = detail => dispatchEvent(new CustomEvent('voice-demo-to-composer', { detail }));
  function attach(id, data, kind, time, file, source) {
    images.set(id, data);
    send({ type: 'study-capture', image: { id, name: file?.name, kind, time, data, file, source } });
  }

  addEventListener('smart-dictation-mac-screenshot', ({ detail: { id, data, time } }) => {
    send({ type: 'study-capture-pending', id });
    attach(id, data, 'mac-screenshot', time);
  });

  addEventListener('video-workspace-capture', async ({ detail: { data, kind, time } }) => {
    const id = window.createPreviewId();
    send({ type: 'study-capture-pending', id });
    try {
      const image = await data;
      if (image) attach(id, image, kind, time);
      else send({ type: 'study-capture-cancel', id });
    } catch {
      send({ type: 'study-capture-error', id, message: 'The local page could not be captured. Try again after it loads.' });
    }
  });

  addEventListener('voice-demo-from-composer', ({ detail }) => {
    if (detail.type === 'study-image-get' && images.has(detail.id)) {
      queueMicrotask(() => send({ type: 'study-image-data', id: detail.id, data: images.get(detail.id) }));
    }
  });

  document.querySelector('#chat-attach').addEventListener('click', () => picker.click());
  function thumbnail(source, width, height) {
    const output = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(width, height));
    output.width = Math.max(1, Math.round(width * scale));
    output.height = Math.max(1, Math.round(height * scale));
    output.getContext('2d').drawImage(source, 0, 0, output.width, output.height);
    return output.toDataURL('image/png');
  }

  async function imageThumbnail(file) {
    const url = URL.createObjectURL(file);
    const image = new Image();
    try {
      image.src = url;
      await image.decode();
      return thumbnail(image, image.naturalWidth, image.naturalHeight);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function videoThumbnail(file) {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    video.muted = true;
    video.preload = 'auto';
    try {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Video timed out')), 15000);
        const done = callback => () => { clearTimeout(timeout); callback(); };
        video.onerror = done(reject);
        video.onseeked = done(resolve);
        video.onloadedmetadata = () => {
          if (Number.isFinite(video.duration) && video.duration > 0) video.currentTime = video.duration / 2;
          else video.onloadeddata = done(resolve);
        };
        video.src = url;
      });
      return thumbnail(video, video.videoWidth, video.videoHeight);
    } finally {
      video.onerror = video.onseeked = video.onloadedmetadata = video.onloadeddata = null;
      video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url);
    }
  }

  async function addFiles(files, source) {
    for (const file of files) {
      const id = window.createPreviewId();
      const time = Date.now();
      send({ type: 'study-capture-pending', id });
      try {
        if (file.type.startsWith('video/')) {
          attach(id, await videoThumbnail(file), 'video', time, file);
        } else if (file.type.startsWith('image/')) {
          if (file.type === 'image/png') attach(id, URL.createObjectURL(file), 'upload', time, file);
          else attach(id, await imageThumbnail(file), 'upload', time);
        } else {
          attach(id, null, 'file', time, file, source);
        }
      } catch {
        // Keep the original upload even if the browser cannot decode its preview.
        attach(id, null, 'file', time, file, source);
      }
    }
  }
  picker.addEventListener('change', () => {
    const files = [...picker.files];
    picker.value = '';
    addFiles(files);
  });
  const panel = document.querySelector('#chat-panel');
  panel.addEventListener('paste', event => {
    if (!event.clipboardData || event.defaultPrevented) return;
    const files = [...event.clipboardData.files];
    let source;
    if (!files.length && event.target.closest('#chat-input, #composer-document')) {
      const text = event.clipboardData.getData('text/plain');
      const recording = panel.querySelector('#chat-form.voice-active:not(.voice-transcribing)');
      if (text.length > 40000 && (recording || AnnotationModel.isLink(text) || text.replace(/(?:\r\n|\r|\n)$/,'').split(/\r\n|\r|\n/).length > 8)) {
        files.push(new File([text], 'Pasted text.txt', {type: 'text/plain'}));
        source='paste';
      }
    }
    if (!files.length) return;
    event.preventDefault();
    addFiles(files, source);
  });
  panel.addEventListener('dragover', event => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  });
  panel.addEventListener('drop', event => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    addFiles([...event.dataTransfer.files]);
  });
})();
