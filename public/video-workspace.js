(() => {
  const workspace = document.querySelector('#video-workspace');
  const divider = document.querySelector('#sidebar-divider');
  const stage = document.querySelector('#video-canvas');
  const ink = document.querySelector('#video-ink');
  const ctx = ink.getContext('2d');
  const mirror = window.workspaceMirror;
  const { rectangle, cropRectangle, draw } = window.AnnotationModel;

  let sidebarWidth = 312;
  let resizeDrag;
  function sidebarLimits() {
    const max = Math.min(480, Math.max(1, workspace.clientWidth - 241));
    return [Math.min(248, max), max];
  }
  function resizeSidebar(width, broadcast = false) {
    const [min, max] = sidebarLimits();
    sidebarWidth = Math.round(Math.max(min, Math.min(max, width)));
    workspace.style.setProperty('--sidebar-width', sidebarWidth + 'px');
    divider.setAttribute('aria-valuemin', min);
    divider.setAttribute('aria-valuemax', max);
    divider.setAttribute('aria-valuenow', sidebarWidth);
    divider.setAttribute('aria-valuetext', sidebarWidth + ' pixels');
    if (broadcast) mirror?.set('sidebar-width', sidebarWidth);
  }
  divider.addEventListener('pointerdown', event => {
    if (event.button !== 0 || resizeDrag) return;
    resizeDrag = { id: event.pointerId, x: event.clientX, width: sidebarWidth };
    divider.setPointerCapture(event.pointerId);
    divider.classList.add('is-dragging');
  });
  divider.addEventListener('pointermove', event => {
    if (resizeDrag?.id === event.pointerId) {
      resizeSidebar(resizeDrag.width + event.clientX - resizeDrag.x, true);
    }
  });
  divider.addEventListener('lostpointercapture', () => {
    resizeDrag = undefined;
    divider.classList.remove('is-dragging');
  });
  divider.addEventListener('keydown', event => {
    const [min, max] = sidebarLimits();
    const step = event.shiftKey ? 32 : 8;
    const widths = { ArrowLeft: sidebarWidth - step, ArrowRight: sidebarWidth + step, Home: min, End: max };
    if (!Object.hasOwn(widths, event.key)) return;
    event.preventDefault();
    resizeSidebar(widths[event.key], true);
  });
  new ResizeObserver(() => resizeSidebar(sidebarWidth)).observe(workspace);
  resizeSidebar(sidebarWidth);
  mirror?.on('sidebar-width', width => resizeSidebar(width));

  let stroke;
  let snapshotCopy;
  const laserLifetime = 1500;
  let batch;
  let fadeFrame;
  let flushTimer;
  let remoteInk;
  function sizeInk() {
    const { width, height } = ink.getBoundingClientRect();
    const density = Math.min(2, devicePixelRatio);
    ink.width = Math.max(1, Math.round(width * density));
    ink.height = Math.max(1, Math.round(height * density));
  }
  function clearInk(broadcast = false) {
    const hadBatch = Boolean(batch);
    if (batch) flushLaser();
    cancelAnimationFrame(fadeFrame);
    remoteInk = null;
    if (broadcast && (stroke || hadBatch)) mirror?.signal('ink', null);
    stroke = undefined;
    ctx.clearRect(0, 0, ink.width, ink.height);
  }
  new ResizeObserver(() => { clearInk(true); sizeInk(); }).observe(stage);
  new MutationObserver(() => clearInk(true)).observe(stage, { attributes: true, attributeFilter: ['data-annotation-mode'] });
  function point(event) {
    const { left, top, width, height } = ink.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(width, event.clientX - left)),
      y: Math.max(0, Math.min(height, event.clientY - top)),
    };
  }
  function background(bounds) {
    const capture = window.workspaceLocalSite.snapshot(ink.width / bounds.width);
    snapshotCopy = capture.copied;
    const done = () => { if (snapshotCopy === capture.copied) snapshotCopy = undefined; };
    capture.copied.then(done, done);
    return capture.image;
  }
  function encode(canvas) {
    return new Promise((resolve, reject) => canvas.toBlob(blob => {
      if (!blob) return reject(new Error('Screenshot encoding failed'));
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    }, 'image/png'));
  }
  function publishCapture(kind, data, time) {
    dispatchEvent(new CustomEvent('video-workspace-capture', { detail: {kind, data, time} }));
  }
  function flushLaser() {
    clearTimeout(flushTimer);
    if (!batch) return;
    const completed = batch;
    batch = undefined;
    completed.finish(completed.strokes);
    paint();
  }
  function beginLaser() {
    if (batch) return;
    const bounds = ink.getBoundingClientRect();
    const source = background(bounds);
    let finish;
    const strokesReady = new Promise(resolve => { finish = resolve; });
    batch = { strokes: [], finish, ended: 0 };
    const data = Promise.all([source, strokesReady]).then(([image, strokes]) => {
      if (!image || !strokes.length) throw new Error('No visible laser stroke to capture');
      draw(image.getContext('2d'), strokes, {
        permanent: true, scaleX: image.width / bounds.width, scaleY: image.height / bounds.height,
      });
      return encode(image);
    });
    publishCapture('laser', data, Date.now());
  }
  function localInk() {
    return [...(batch?.strokes || []), ...(stroke ? [stroke] : [])];
  }
  function paint() {
    cancelAnimationFrame(fadeFrame);
    ctx.clearRect(0, 0, ink.width, ink.height);
    const bounds = ink.getBoundingClientRect();
    const ended = remoteInk ? remoteInk.ended : stroke ? 0 : batch?.ended;
    const marks = remoteInk ? remoteInk.marks : localInk();
    if (!marks.length) return;
    const now = Date.now();
    draw(ctx, marks.map(mark => ({...mark, ended, fadeDuration: laserLifetime})), {
      now, permanent: !ended, scaleX: ink.width / bounds.width, scaleY: ink.height / bounds.height,
    });
    if (ended && now - ended < laserLifetime) fadeFrame = requestAnimationFrame(paint);
  }
  function updateInk() {
    paint();
    const {width,height} = ink.getBoundingClientRect();
    const marks = localInk().map(({kind, points, dotted}) => ({
      kind, dotted, points: points.map(p => ({x:p.x/width, y:p.y/height})),
    }));
    mirror?.signal('ink', marks.length ? {marks, ended: stroke ? 0 : batch.ended} : null);
  }
  mirror?.on('ink', value => {
    if (stroke || batch) return;
    const {width,height} = ink.getBoundingClientRect();
    remoteInk = value?.marks ? {...value, marks: value.marks.map(mark => ({
      ...mark, points: mark.points.map(p => ({x:p.x*width, y:p.y*height})),
    }))} : null;
    paint();
  });
  ink.addEventListener('pointerdown', event => {
    if (event.button !== 0 || stroke) return;
    event.preventDefault();
    remoteInk = null;
    const kind = stage.dataset.annotationMode;
    if (batch && (kind !== 'laser' || Date.now() - batch.ended >= laserLifetime)) flushLaser();
    clearTimeout(flushTimer);
    stroke = { id: event.pointerId, kind, dotted: kind === 'rectangle', points: [point(event)] };
    if (kind === 'rectangle') {
      const source = Promise.resolve(background(ink.getBoundingClientRect()));
      source.catch(() => {}); // A cancelled drag may never consume its snapshot.
      stroke.source = source;
    }
    ink.setPointerCapture(event.pointerId);
    updateInk();
  });
  function qualifies(mark) {
    return mark.points.some(p => Math.hypot(p.x-mark.points[0].x,p.y-mark.points[0].y) >= 12);
  }
  function extendStroke(event) {
    if (stroke.kind === 'rectangle') stroke.points[1] = point(event);
    else {
      const samples = event.getCoalescedEvents?.();
      for (const sample of samples?.length ? samples : [event]) stroke.points.push(point(sample));
      if (!batch && qualifies(stroke)) beginLaser();
    }
  }
  ink.addEventListener('pointermove', event => {
    if (stroke?.id !== event.pointerId) return;
    extendStroke(event);
    updateInk();
  });
  function finishStroke() {
    const completed = stroke;
    stroke = undefined;
    if (ink.hasPointerCapture(completed.id)) ink.releasePointerCapture(completed.id);
    if (completed.kind === 'laser') {
      if (batch) {
        if (qualifies(completed)) batch.strokes.push(completed);
        batch.ended = Date.now();
        flushTimer = setTimeout(flushLaser, laserLifetime);
      }
      updateInk();
      return;
    }
    updateInk();
    const selection = rectangle(completed.points[0], completed.points.at(-1));
    if (selection.width < 4 || selection.height < 4) return;
    const bounds = ink.getBoundingClientRect();
    const data = completed.source.then(image => {
      const {x,y,width,height} = cropRectangle(selection,bounds,image);
      const output = document.createElement('canvas');
      output.width = width;
      output.height = height;
      output.getContext('2d').drawImage(image,x,y,width,height,0,0,width,height);
      return encode(output);
    });
    publishCapture('rectangle',data,Date.now());
  }
  ink.addEventListener('pointerup', event => {
    if (stroke?.id !== event.pointerId) return;
    extendStroke(event);
    finishStroke();
  });
  ink.addEventListener('lostpointercapture', event => {
    if (stroke?.id === event.pointerId) clearInk(true);
  });
  stage.addEventListener('wheel', event => {
    if (!stage.dataset.annotationMode || event.ctrlKey || event.metaKey) return;
    const local = window.workspaceLocalSite;
    event.preventDefault();
    const { clientX, clientY, deltaX, deltaY, deltaMode, shiftKey } = event;
    const shiftScroll = shiftKey && !deltaX;
    const unit = deltaMode === 1 ? 16 : 1;
    const left = (shiftScroll ? deltaY : deltaX) * (deltaMode === 2 ? stage.clientWidth : unit);
    const top = (shiftScroll ? 0 : deltaY) * (deltaMode === 2 ? stage.clientHeight : unit);
    if (!left && !top) return;
    if (stroke) finishStroke();
    if (batch) { flushLaser(); updateInk(); }
    const scroll = () => local.scrollAt(clientX, clientY, left, top);
    // The page can move as soon as the capture renderer has copied its DOM.
    if (snapshotCopy) snapshotCopy.then(scroll);
    else scroll();
  }, { passive: false });
})();
