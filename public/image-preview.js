(() => {
  const dialog = document.querySelector('#attachment-preview');
  const shade = dialog.querySelector('.attachment-preview-shade');
  const image = dialog.querySelector('img');
  const closeButton = dialog.querySelector('button');
  const frame = dialog.querySelector('.attachment-preview-frame');
  const text = dialog.querySelector('.attachment-preview-text');
  const rim = dialog.querySelector('.attachment-preview-rim');
  let player, videoURL, thumbnailContent, thumbnailAccent, thumbnailStyle, previewStyle;
  let source, imageMotion, shadeMotion, rimMotion, buttonMotion, mediaMotion, closing;
  let sourceFade, previewFade, accentFade;
  let request = 0;
  let resumeVideo = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function setting(name, fallback) {
    const value = parseFloat(getComputedStyle(dialog).getPropertyValue(name));
    return Number.isFinite(value) ? value : fallback;
  }
  const timing = () => ({
    duration: reduced.matches ? 0 : setting('--image-preview-duration', 400),
    easing: 'cubic-bezier(0.2, 0.8, 0, 1)',
    fill: 'both',
  });

  function geometry(rect, radius, padding = '0px') {
    return { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px', borderRadius: radius, padding };
  }

  function surfaceStyle(element) {
    const style = getComputedStyle(element);
    return { backgroundColor: style.backgroundColor, backdropFilter: style.backdropFilter };
  }

  function thumbnailGeometry() {
    const style = getComputedStyle(source);
    const overlay = getComputedStyle(source, '::after');
    frame.style.cornerShape = style.cornerShape;
    const hasOverlay = overlay.content !== 'none' && overlay.content !== 'normal';
    rim.style.borderWidth = (parseFloat(style.borderTopWidth) + (hasOverlay ? parseFloat(overlay.borderTopWidth) : 0)) + 'px';
    rim.style.borderColor = hasOverlay ? overlay.borderTopColor : style.borderTopColor;
    return geometry(source.getBoundingClientRect(), style.borderRadius, style.borderTopWidth);
  }

  const closeGap = () => dialog.hasAttribute('data-text') ? setting('--text-preview-close-gap', 16) : 16;

  function fullSize() {
    const padding = setting('--image-preview-padding', 16);
    const controlsHeight = closeButton.offsetHeight + closeGap();
    const maxWidth = Math.max(1, Math.min(innerWidth * setting('--attachment-preview-max-width', 75) / 100, innerWidth - 2 * padding));
    const maxHeight = Math.max(1, Math.min(innerHeight * setting('--attachment-preview-max-height', 75) / 100, innerHeight - controlsHeight - 2 * padding));
    let width, height;
    if (source.previewText) {
      width = Math.min(setting('--text-preview-panel-max-width', 620), maxWidth);
      text.style.width = 'max(1px, calc(' + width + 'px - var(--text-preview-scroll-right, 4px)))';
      text.style.maxHeight = 'none';
      height = Math.min(maxHeight, text.scrollHeight);
      text.style.maxHeight = height + 'px';
    } else {
      const { naturalWidth, naturalHeight } = source.querySelector('img');
      const scale = Math.min(maxWidth / naturalWidth, maxHeight / naturalHeight);
      width = naturalWidth * scale;
      height = naturalHeight * scale;
    }
    const top = Math.min((innerHeight - height) / 2, innerHeight - padding - controlsHeight - height);
    return geometry({left: (innerWidth-width)/2, top, width, height}, '8px');
  }

  function buttonPose(rect, opacity, scale) {
    return {
      left: (parseFloat(rect.left) + parseFloat(rect.width) / 2) + 'px',
      top: (parseFloat(rect.top) + parseFloat(rect.height) + closeGap()) + 'px',
      opacity, scale,
    };
  }

  function animateTextLayer(element, reveal, motionTiming, initial) {
    const clear = { opacity: 1, filter: 'blur(0px)' };
    const blurred = { opacity: 0, filter: 'blur(3px)' };
    const style = getComputedStyle(element);
    const from = initial ? (reveal ? blurred : clear) : { opacity: style.opacity, filter: style.filter };
    for (const animation of element.getAnimations()) animation.cancel();
    element.animate([from, reveal ? clear : blurred], motionTiming);
  }

  function crossfadeAtLanding(motionTiming, initial) {
    const sourceOpacity = initial ? 0 : Number(getComputedStyle(source).opacity);
    const previewOpacity = initial ? 1 : Number(getComputedStyle(frame).opacity);
    sourceFade?.cancel();
    previewFade?.cancel();
    const handoffTiming = { ...motionTiming, easing: 'linear' };
    const fade = (element, from, to) => element.animate(
      closing ? [{ opacity: from }, { opacity: from, offset: .72 }, { opacity: to }]
        : [{ opacity: from }, { opacity: to }],
      handoffTiming
    );
    sourceFade = fade(source, sourceOpacity, closing ? 1 : 0);
    previewFade = fade(frame, previewOpacity, closing ? 0 : 1);
    if (thumbnailAccent) {
      const opacity = initial ? 1 : Number(getComputedStyle(thumbnailAccent).opacity);
      accentFade?.cancel();
      thumbnailAccent.style.opacity = '0';
      accentFade = thumbnailAccent.animate(
        [{ opacity }, { opacity: closing ? 1 : 0 }],
        motionTiming
      );
    }
  }

  function move(to, { initialFrom, reversing = false } = {}) {
    const current = getComputedStyle(frame);
    const from = initialFrom ?? geometry(frame.getBoundingClientRect(), current.borderRadius, current.paddingTop);
    const fromSurface = initialFrom ? thumbnailStyle : surfaceStyle(frame);
    const toSurface = closing ? thumbnailStyle : previewStyle;
    const fromShade = initialFrom ? 0 : Number(getComputedStyle(shade).opacity);
    const toShade = closing ? 0 : 1;
    const fromRim = initialFrom ? 1 : Number(getComputedStyle(rim).opacity);
    const currentButton = getComputedStyle(closeButton);
    const start = initialFrom ? buttonPose(from, 0, .85) : {
      left: currentButton.left, top: currentButton.top, opacity: currentButton.opacity,
      scale: currentButton.scale === 'none' ? 1 : currentButton.scale,
    };
    const end = buttonPose(to, toShade, closing ? .85 : 1);
    const motionTiming = timing();
    if (reversing && motionTiming.duration) {
      motionTiming.duration *= Math.max(.12, Math.abs(fromShade - toShade));
    }
    buttonMotion?.cancel();
    imageMotion?.cancel();
    shadeMotion?.cancel();
    rimMotion?.cancel();
    Object.assign(frame.style, to);
    Object.assign(closeButton.style, end);
    shade.style.opacity = toShade;
    buttonMotion = closeButton.animate([start, end], motionTiming);
    imageMotion = frame.animate([{ ...from, ...fromSurface }, { ...to, ...toSurface }], motionTiming);
    shadeMotion = shade.animate([{ opacity: fromShade }, { opacity: toShade }], { ...motionTiming, duration: reduced.matches ? 0 : 300, easing: 'cubic-bezier(.5,0,0,1)' });
    rimMotion = rim.animate([{ opacity: fromRim }, { opacity: closing ? 1 : 0 }], motionTiming);
    if (source.previewText) animateTextLayer(text, !closing, motionTiming, !!initialFrom);
    else {
      const media = player ?? image;
      const filter = getComputedStyle(media).filter;
      mediaMotion?.cancel();
      mediaMotion = media.animate(
        [{ filter }, { filter: 'blur(1px)', offset: .5 }, { filter: 'blur(0px)' }],
        motionTiming
      );
    }
    if (thumbnailContent) animateTextLayer(thumbnailContent, closing, motionTiming, !!initialFrom);
    crossfadeAtLanding(motionTiming, !!initialFrom);
    return imageMotion;
  }

  function reopen(broadcast = true) {
    closing = false;
    closeButton.setAttribute('aria-label', 'Close preview');
    move(fullSize(), { reversing: true }).finished.catch(() => {});
    if (resumeVideo) player?.play().catch(() => {});
    if (broadcast) window.workspaceMirror?.set('image-preview', source.dataset.imageId);
  }

  async function open(trigger, broadcast = true) {
    if (dialog.open) {
      if (closing && trigger.dataset.imageId === source.dataset.imageId) reopen(broadcast);
      return;
    }
    const thumbnail = trigger.querySelector('img');
    if (!trigger.previewText && !thumbnail?.src) return;
    const attempt = ++request;
    let content;
    try {
      if (trigger.previewText) content = await trigger.previewText();
      else await thumbnail.decode();
    } catch { return; }
    if (attempt !== request || dialog.open || !trigger.isConnected) return;
    source = trigger;
    closing = false;
    dialog.toggleAttribute('data-text', Boolean(trigger.previewText));
    dialog.toggleAttribute('data-note', trigger.dataset.kind === 'note');
    text.textContent = content ?? '';
    text.scrollTop = 0;
    if (thumbnail) {
      image.src = thumbnail.currentSrc || thumbnail.src;
      image.alt = thumbnail.alt;
    }
    const excerpt = trigger.querySelector('.composer-note-preview');
    const glyph = trigger.querySelector('.document-tile > svg');
    const thumbnailLayer = excerpt ?? glyph;
    if (trigger.previewText && thumbnailLayer) {
      const style = getComputedStyle(thumbnailLayer);
      thumbnailContent = thumbnailLayer.cloneNode(true);
      thumbnailContent.inert = true;
      thumbnailContent.setAttribute('aria-hidden', 'true');
      thumbnailContent.classList.add(excerpt ? 'preview-text-excerpt' : 'preview-text-glyph');
      Object.assign(thumbnailContent.style, {
        width: style.width, height: style.height, color: style.color, font: style.font,
      });
      frame.insertBefore(thumbnailContent, rim);
    }
    if (excerpt) {
      const accent = getComputedStyle(trigger, '::before');
      thumbnailAccent = document.createElement('span');
      thumbnailAccent.className = 'preview-thumbnail-accent';
      thumbnailAccent.setAttribute('aria-hidden', 'true');
      Object.assign(thumbnailAccent.style, {
        width: accent.width, backgroundColor: accent.backgroundColor, borderRadius: accent.borderRadius,
      });
      frame.insertBefore(thumbnailAccent, rim);
    }
    // Clear the previous preview's animation before sampling this attachment's material.
    imageMotion?.cancel();
    thumbnailStyle = surfaceStyle(trigger);
    previewStyle = surfaceStyle(frame);
    const from = thumbnailGeometry();
    source.classList.add('attachment-preview-source');
    dialog.showModal();
    if (broadcast) window.workspaceMirror?.set('image-preview', source.dataset.imageId);
    move(fullSize(), { initialFrom: from }).finished.catch(() => {});
    if (trigger.previewFile) {
      player = document.createElement('video');
      player.controls = true; player.playsInline = true;
      player.poster = image.src;
      videoURL = URL.createObjectURL(trigger.previewFile);
      player.src = videoURL;
      frame.insertBefore(player, rim);
      player.play().catch(() => {});
    }
  }

  async function dismiss(broadcast = true) {
    ++request;
    if (!dialog.open || closing) return;
    const reversing = imageMotion?.playState === 'running';
    closing = true;
    closeButton.setAttribute('aria-label', 'Reopen preview');
    resumeVideo = !!player && !player.paused;
    player?.pause();
    if (broadcast) window.workspaceMirror?.set('image-preview', null);
    const current = getComputedStyle(frame);
    const to = source.isConnected ? thumbnailGeometry() : geometry(frame.getBoundingClientRect(), current.borderRadius, current.paddingTop);
    const motion = move(to, { reversing });
    try { await Promise.all([motion.finished, shadeMotion.finished]); } catch { return; }
    if (!closing || motion !== imageMotion) return;
    if (player) {
      player.remove(); player.removeAttribute('src'); player.load();
      URL.revokeObjectURL(videoURL); player = undefined;
    }
    source.classList.remove('attachment-preview-source');
    dialog.close();
    sourceFade?.cancel();
    previewFade?.cancel();
    accentFade?.cancel();
    thumbnailAccent?.remove();
    thumbnailAccent = undefined;
    closeButton.setAttribute('aria-label', 'Close preview');
    if (broadcast) (source.querySelector('.composer-note-preview') ?? source).focus({ preventScroll: true });
    thumbnailContent?.remove();
    thumbnailContent = undefined;
    for (const animation of text.getAnimations()) animation.cancel();
    image.removeAttribute('src');
    mediaMotion?.cancel();
  }

  shade.addEventListener('click', () => dismiss());
  closeButton.addEventListener('click', () => closing ? reopen() : dismiss());
  frame.addEventListener('click', () => { if (closing) reopen(); });
  dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
  function updateSize() {
    if (!dialog.open || closing) return;
    if (imageMotion?.playState === 'running') {
      move(fullSize(), { reversing: true }).finished.catch(() => {});
      return;
    }
    const destination = fullSize();
    imageMotion?.cancel();
    buttonMotion?.cancel();
    Object.assign(frame.style, destination);
    Object.assign(closeButton.style, buttonPose(destination, 1, 1));
  }
  addEventListener('resize', updateSize);
  addEventListener('image-preview-settings-change', updateSize);
  window.openAttachmentPreview = open;
  window.workspaceMirror?.on('image-preview', id => {
    if (!id) { dismiss(false); return; }
    const matches = [...document.querySelectorAll('.study-capture-image, #composer-document blockquote[data-image-id]')].filter(item => item.dataset.imageId === id);
    const trigger = matches.find(item => item.getClientRects().length);
    if (trigger) open(trigger, false);
  });
})();
