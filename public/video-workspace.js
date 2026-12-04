(() => {
  const workspace = document.querySelector('#video-workspace');
  const divider = document.querySelector('#sidebar-divider');
  const stage = document.querySelector('#video-canvas');
  const panel = document.querySelector('#chat-panel');
  const form = document.querySelector('#chat-form');
  const history = panel.querySelector('.chat-history');
  const restore = document.createElement('button');
  restore.type = 'button';
  restore.id = 'restore-chat-sidebar';
  restore.setAttribute('aria-label', 'Show chat sidebar');
  restore.title = 'Show chat sidebar';
  restore.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="6" width="14" height="12" rx="2"/><path d="M10 6v12"/></svg>';
  form.querySelector('#chat-attach').after(restore);
  const ink = document.querySelector('#video-ink');
  const ctx = ink.getContext('2d');
  const mirror = window.workspaceMirror;
  const { rectangle, cropRectangle, draw } = window.AnnotationModel;

  let sidebarWidth = 312;
  let resizeDrag;
  let composerShift;
  let composerDrag;
  let suppressDragClick = false;
  let floatingResize;
  let restoreTimer;
  const composerAnchors = {
    'top-left': [0, 0], 'top-right': [1, 0],
    'bottom-left': [0, 1], 'bottom-center': [.5, 1], 'bottom-right': [1, 1],
  };
  const shiftMotion = {duration:320, easing:'cubic-bezier(.2,.8,0,1)'};
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function setComposerAnchor(anchor, broadcast = false) {
    if (!Object.hasOwn(composerAnchors, anchor)) return;
    workspace.dataset.composerAnchor = anchor;
    if (broadcast) mirror?.set('composer-anchor', anchor);
  }
  function moveComposerFrom(from) {
    if (reducedMotion.matches || form.classList.contains('composer-floating')) return;
    const to = form.getBoundingClientRect();
    const x = from.left + (from.width - to.width) / 2 - to.left;
    const y = from.bottom - to.bottom;
    if (!x && !y) return;
    composerShift = panel.animate([{translate: `${x}px ${y}px`}, {translate: '0px 0px'}], shiftMotion);
  }
  function setCollapsed(value, broadcast = false) {
    if (workspace.hasAttribute('data-sidebar-collapsed') === value) return;
    const from = form.getBoundingClientRect();
    finishSidebarResize();
    finishComposerDrag();
    finishFloatingResize();
    composerShift?.cancel();
    clearTimeout(restoreTimer);
    workspace.classList.toggle('is-restoring-sidebar', !value);
    workspace.toggleAttribute('data-sidebar-collapsed', value);
    if (!value) restoreTimer = setTimeout(() => workspace.classList.remove('is-restoring-sidebar'), 320);
    history.inert = value;
    if (value) resizeSidebar(sidebarLimits()[0]);
    dispatchEvent(new Event('composer-geometry-change'));
    moveComposerFrom(from);
    if (broadcast) mirror?.set('sidebar-collapsed', value);
  }
  restore.addEventListener('click', () => {
    setCollapsed(false, true);
    divider.focus({preventScroll:true});
  });
  function floatingWidthLimits() {
    const inset = parseFloat(getComputedStyle(workspace).getPropertyValue('--workspace-control-inset'));
    const max = Math.max(1, Math.min(512, workspace.clientWidth - 2 * inset));
    return [Math.min(220, max), max];
  }
  function clampFloatingWidth(width) {
    const [min, max] = floatingWidthLimits();
    return Math.round(Math.max(min, Math.min(max, width)));
  }
  function saveFloatingWidth(width) {
    dispatchEvent(new CustomEvent('floating-composer-resize', {detail: width}));
  }
  function finishFloatingResize(event) {
    if (!floatingResize || (event && event.pointerId !== floatingResize.id)) return;
    const {edge, id, width} = floatingResize;
    floatingResize = undefined;
    edge.classList.remove('is-dragging');
    workspace.style.removeProperty('--floating-resize-width');
    if (edge.hasPointerCapture(id)) edge.releasePointerCapture(id);
    if (event?.type === 'pointerup') saveFloatingWidth(width);
  }
  const floatingEdges = ['left', 'right'].map(side => {
    const edge = document.createElement('div');
    edge.className = 'floating-resize-edge';
    edge.dataset.side = side;
    edge.tabIndex = 0;
    edge.setAttribute('role', 'slider');
    edge.setAttribute('aria-label', 'Floating composer width, ' + side + ' edge');
    edge.setAttribute('aria-orientation', 'horizontal');
    edge.addEventListener('pointerdown', event => {
      if (event.button !== 0 || floatingResize || composerDrag) return;
      event.stopPropagation();
      event.preventDefault();
      const start = form.getBoundingClientRect().width;
      const direction = side === 'right' ? 1 : -1;
      const centered = !workspace.dataset.composerAnchor || workspace.dataset.composerAnchor === 'bottom-center';
      floatingResize = {edge, id:event.pointerId, x:event.clientX, start, width:start, multiplier:direction * (centered ? 2 : 1)};
      edge.setPointerCapture(event.pointerId);
      edge.classList.add('is-dragging');
    });
    edge.addEventListener('pointermove', event => {
      if (floatingResize?.id !== event.pointerId) return;
      const {start, x, multiplier} = floatingResize;
      const width = clampFloatingWidth(start + (event.clientX - x) * multiplier);
      floatingResize.width = width;
      workspace.style.setProperty('--floating-resize-width', width + 'px');
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) edge.addEventListener(event, finishFloatingResize);
    edge.addEventListener('keydown', event => {
      const width = form.getBoundingClientRect().width;
      const step = event.shiftKey ? 32 : 8;
      const [min, max] = floatingWidthLimits();
      const sizes = {ArrowLeft:width - step, ArrowRight:width + step, Home:min, End:max};
      if (!Object.hasOwn(sizes, event.key)) return;
      event.preventDefault();
      saveFloatingWidth(clampFloatingWidth(sizes[event.key]));
    });
    form.append(edge);
    return edge;
  });
  new ResizeObserver(() => {
    const [min, max] = floatingWidthLimits();
    const width = clampFloatingWidth(form.getBoundingClientRect().width);
    for (const edge of floatingEdges) {
      edge.setAttribute('aria-valuemin', min);
      edge.setAttribute('aria-valuemax', max);
      edge.setAttribute('aria-valuenow', width);
      edge.setAttribute('aria-valuetext', width + ' pixels');
    }
  }).observe(panel);
  form.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || composerDrag || floatingResize || !workspace.hasAttribute('data-sidebar-collapsed')
      || form.matches('.composer-floating, .composer-expanded') || document.querySelector('#attachment-preview[open]')) return;
    suppressDragClick = false;
    const target = event.target;
    if (target.closest('#composer-input-viewport')) return;
    target.setPointerCapture(event.pointerId);
    composerDrag = {id:event.pointerId, x:event.clientX, y:event.clientY, target, start:form.getBoundingClientRect()};
  });
  form.addEventListener('dragstart', event => {
    if (composerDrag) event.preventDefault();
  });
  form.addEventListener('click', event => {
    if (!suppressDragClick || event.detail === 0) return;
    suppressDragClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  function positionComposerDrag(drag, event) {
    const x = event.clientX - drag.x, y = event.clientY - drag.y;
    if (!drag.base) {
      if (Math.hypot(x, y) < 5) return;
      composerShift?.cancel();
      drag.base = form.getBoundingClientRect();
      drag.inset = parseFloat(getComputedStyle(workspace).getPropertyValue('--workspace-control-inset'));
      if (event.type === 'pointermove' && drag.target !== form) {
        // A tap still belongs to the original control. Once dragging, keep
        // capture on the form even if that control or its SVG is replaced.
        form.setPointerCapture(drag.id);
        drag.target = form;
      }
      workspace.setAttribute('data-composer-dragging', '');
    }
    const {base, start, inset} = drag;
    const left = Math.max(inset, Math.min(innerWidth - inset - base.width, start.left + x));
    const top = Math.max(inset, Math.min(innerHeight - inset - base.height, start.top + y));
    panel.style.translate = `${left - base.left}px ${top - base.top}px`;
  }
  window.addEventListener('pointermove', event => {
    if (composerDrag?.id !== event.pointerId) return;
    positionComposerDrag(composerDrag, event);
    if (composerDrag.base) event.preventDefault();
  }, {capture:true, passive:false});
  function finishComposerDrag(event) {
    if (!composerDrag || (event && composerDrag.id !== event.pointerId)) return;
    if (event?.type === 'lostpointercapture' && event.target !== composerDrag.target && composerDrag.target.isConnected) return;
    const drag = composerDrag;
    const dropped = event?.type === 'pointerup';
    if (dropped) positionComposerDrag(drag, event);
    composerDrag = undefined;
    if (drag.target.hasPointerCapture(drag.id)) drag.target.releasePointerCapture(drag.id);
    if (!drag.base) return;
    workspace.removeAttribute('data-composer-dragging');
    const from = form.getBoundingClientRect();
    panel.style.translate = '';
    if (dropped) {
      suppressDragClick = true;
      let nearest, distance = Infinity;
      for (const [anchor, [x, y]] of Object.entries(composerAnchors)) {
        const left = drag.inset + x * (innerWidth - 2 * drag.inset - from.width);
        const top = drag.inset + y * (innerHeight - 2 * drag.inset - from.height);
        const delta = Math.hypot(from.left - left, from.top - top);
        if (delta < distance) { nearest = anchor; distance = delta; }
      }
      setComposerAnchor(nearest, true);
    }
    moveComposerFrom(from);
  }
  window.addEventListener('pointerup', finishComposerDrag, true);
  window.addEventListener('pointercancel', finishComposerDrag, true);
  window.addEventListener('lostpointercapture', finishComposerDrag, true);
  mirror?.on('composer-anchor', anchor => setComposerAnchor(anchor));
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
    if (event.button !== 0 || resizeDrag || workspace.hasAttribute('data-sidebar-collapsed')) return;
    resizeDrag = { id: event.pointerId, x: event.clientX, width: sidebarWidth };
    divider.setPointerCapture(event.pointerId);
    divider.classList.add('is-dragging');
  });
  function finishSidebarResize(event) {
    if (!resizeDrag || (event && event.pointerId !== resizeDrag.id)) return;
    const {id} = resizeDrag;
    resizeDrag = undefined;
    divider.classList.remove('is-dragging');
    if (divider.hasPointerCapture(id)) divider.releasePointerCapture(id);
  }
  function moveSidebarDivider(event) {
    if (resizeDrag?.id !== event.pointerId) return;
    if (event.type === 'pointermove' && !(event.buttons & 1)) {
      finishSidebarResize(event);
      return;
    }
    const width = resizeDrag.width + event.clientX - resizeDrag.x;
    if (width <= sidebarLimits()[0] * .75) {
      const focusDivider = document.activeElement === divider;
      setCollapsed(true, true);
      if (focusDivider) restore.focus({preventScroll:true});
    } else if (Math.round(width) !== sidebarWidth) resizeSidebar(width, true);
    if (event.type === 'pointerup') finishSidebarResize(event);
  }
  window.addEventListener('pointermove', moveSidebarDivider, true);
  window.addEventListener('pointerup', moveSidebarDivider, true);
  window.addEventListener('pointercancel', finishSidebarResize, true);
  divider.addEventListener('lostpointercapture', finishSidebarResize);
  window.addEventListener('blur', () => finishSidebarResize());
  divider.addEventListener('keydown', event => {
    const [min, max] = sidebarLimits();
    const step = event.shiftKey ? 32 : 8;
    const widths = { ArrowLeft: sidebarWidth - step, ArrowRight: sidebarWidth + step, Home: min, End: max };
    if (!Object.hasOwn(widths, event.key)) return;
    event.preventDefault();
    if (event.shiftKey && event.key === 'ArrowLeft' && sidebarWidth === min) {
      setCollapsed(true, true);
      restore.focus({preventScroll:true});
      return;
    }
    resizeSidebar(widths[event.key], true);
  });
  new ResizeObserver(() => resizeSidebar(sidebarWidth)).observe(workspace);
  resizeSidebar(sidebarWidth);
  mirror?.on('sidebar-width', width => resizeSidebar(width));
  mirror?.on('sidebar-collapsed', value => setCollapsed(Boolean(value)));
  try {
    const saved = JSON.parse(sessionStorage.getItem('smart-dictation-shell-refresh'));
    sessionStorage.removeItem('smart-dictation-shell-refresh');
    if (saved) {
      if (Number.isFinite(saved.width)) resizeSidebar(saved.width);
      setComposerAnchor(saved.anchor);
      if (saved.collapsed) setCollapsed(true);
    }
  } catch {}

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
  function clearInk(broadcast = false, preserveStroke = false) {
    const hadInk = Boolean(stroke || batch);
    if (preserveStroke && stroke?.kind === 'laser') finishStroke();
    else if (stroke) {
      const {id} = stroke;
      stroke = undefined;
      if (ink.hasPointerCapture(id)) ink.releasePointerCapture(id);
    }
    if (batch) flushLaser();
    cancelAnimationFrame(fadeFrame);
    remoteInk = null;
    if (broadcast && hadInk) mirror?.signal('ink', null);
    stage.removeAttribute('data-annotation-gesture');
    ctx.clearRect(0, 0, ink.width, ink.height);
  }
  new ResizeObserver(() => {
    if (stroke?.kind === 'rectangle') {
      sizeInk();
      paint();
      return;
    }
    clearInk(true, true);
    sizeInk();
  }).observe(stage);
  new MutationObserver(() => clearInk(true)).observe(stage, { attributes: true, attributeFilter: ['data-annotation-mode'] });
  function point(event, { left, top, width, height } = ink.getBoundingClientRect()) {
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
  addEventListener('finish-pending-laser-capture', () => { if (!stroke) flushLaser(); });
  function beginLaser() {
    if (batch) return;
    const bounds = ink.getBoundingClientRect();
    const source = background(bounds);
    source.catch(() => {}); // A resize can cancel the stroke before its snapshot is used.
    let finish;
    const strokesReady = new Promise(resolve => { finish = resolve; });
    batch = { strokes: [], finish, ended: 0 };
    const data = strokesReady.then(async strokes => {
      if (!strokes.length) return null;
      const image = await source;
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
    if (kind !== 'rectangle' && kind !== 'laser') return;
    if (batch && (kind !== 'laser' || Date.now() - batch.ended >= laserLifetime)) flushLaser();
    clearTimeout(flushTimer);
    stroke = { id: event.pointerId, kind, dotted: kind === 'rectangle', points: [point(event)] };
    stage.setAttribute('data-annotation-gesture', '');
    if (kind === 'rectangle') {
      stroke.bounds = ink.getBoundingClientRect();
      const source = background(stroke.bounds);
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
    if (stroke.kind === 'rectangle') stroke.points[1] = point(event, stroke.bounds);
    else {
      const samples = event.getCoalescedEvents?.();
      for (const sample of samples?.length ? samples : [event]) stroke.points.push(point(sample));
      if (!batch && qualifies(stroke)) beginLaser();
    }
  }
  window.addEventListener('pointermove', event => {
    if (stroke?.id !== event.pointerId) return;
    if (stroke.kind === 'rectangle' && !(event.buttons & 1)) {
      finishStroke();
      return;
    }
    extendStroke(event);
    updateInk();
  }, true);
  function finishStroke() {
    const completed = stroke;
    stroke = undefined;
    stage.removeAttribute('data-annotation-gesture');
    if (ink.hasPointerCapture(completed.id)) ink.releasePointerCapture(completed.id);
    if (completed.kind === 'laser') {
      if (batch) {
        if (qualifies(completed)) batch.strokes.push(completed);
        batch.ended = Date.now();
        flushTimer = setTimeout(flushLaser, laserLifetime);
      }
      updateInk();
      if (completed.wheels?.length) {
        flushLaser();
        for (const event of completed.wheels) forwardWheel(event);
      }
      return;
    }
    updateInk();
    const selection = rectangle(completed.points[0], completed.points.at(-1));
    if (selection.width >= 4 && selection.height >= 4) {
      const data = completed.source.then(image => {
        const {x,y,width,height} = cropRectangle(selection,completed.bounds,image);
        const output = document.createElement('canvas');
        output.width = width;
        output.height = height;
        output.getContext('2d').drawImage(image,x,y,width,height,0,0,width,height);
        return encode(output);
      });
      publishCapture('rectangle',data,Date.now());
    }
    for (const event of completed.wheels ?? []) forwardWheel(event);
  }
  window.addEventListener('pointerup', event => {
    if (stroke?.id !== event.pointerId) return;
    extendStroke(event);
    finishStroke();
  }, true);
  window.addEventListener('pointercancel', event => {
    if (stroke?.id !== event.pointerId) return;
    if (stroke.kind === 'laser') finishStroke();
    else {
      const wheels = stroke.wheels;
      clearInk(true);
      for (const wheel of wheels ?? []) forwardWheel(wheel);
    }
  }, true);
  ink.addEventListener('lostpointercapture', event => {
    if (stroke?.id !== event.pointerId) return;
    // Capture loss can occur without pointerup. Keep the last drawn bounds.
    finishStroke();
  });
  function forwardWheel(event) {
    const scroll = () => window.workspaceLocalSite.forwardWheel(event);
    // Finish cloning the pre-scroll view before moving the underlying page.
    if (snapshotCopy) snapshotCopy.then(scroll);
    else scroll();
  }
  stage.addEventListener('wheel', event => {
    if (!stage.dataset.annotationMode || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (!event.deltaX && !event.deltaY) return;
    if (stroke) {
      (stroke.wheels ??= []).push(event);
      return;
    }
    if (batch) { flushLaser(); updateInk(); }
    forwardWheel(event);
  }, { passive: false });
})();
