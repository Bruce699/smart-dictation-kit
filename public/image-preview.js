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
  let accentFade, photoSize, photoPadding;
  const obscuredThumbnails = new Set();
  const thumbnailObserver = new MutationObserver(hidePreviewThumbnails);
  let transformPhoto = false;
  let request = 0;
  let pendingTrigger;
  let resumeVideo = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function setting(name, fallback) {
    const value = parseFloat(getComputedStyle(dialog).getPropertyValue(name));
    return Number.isFinite(value) ? value : fallback;
  }
  function timing(returning) {
    const direction = returning ? 'close' : 'open';
    const easing = getComputedStyle(dialog).getPropertyValue('--image-preview-' + direction + '-easing').trim();
    return {
      duration: reduced.matches ? 0 : setting('--image-preview-' + direction + '-duration', returning ? 240 : 400),
      easing: easing || 'cubic-bezier(0.2, 0.8, 0, 1)',
      fill: 'both',
    };
  }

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
    if (transformPhoto) photoSize = { width, height };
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

  function hidePreviewThumbnails() {
    const id = source.dataset.imageId;
    const copies = id ? document.querySelectorAll(
      `.study-capture-image[data-image-id="${CSS.escape(id)}"], blockquote[data-image-id="${CSS.escape(id)}"]`
    ) : [];
    for (const thumbnail of [source, ...copies]) {
      thumbnail.classList.add('attachment-preview-source');
      obscuredThumbnails.add(thumbnail);
    }
  }

  function animateAccent(motionTiming, initial) {
    if (!thumbnailAccent) return;
    const opacity = initial ? 1 : Number(getComputedStyle(thumbnailAccent).opacity);
    accentFade?.cancel();
    thumbnailAccent.style.opacity = '0';
    accentFade = thumbnailAccent.animate(
      [{ opacity }, { opacity: closing ? 1 : 0 }],
      motionTiming
    );
  }

  function thumbnailViewport(thumbnail) {
    return thumbnail.closest('#chat-attachments, #chat-messages, #composer-document');
  }

  function stopThumbnailScroll(thumbnail) {
    const viewport = thumbnailViewport(thumbnail);
    viewport?.scrollTo({left:viewport.scrollLeft, top:viewport.scrollTop, behavior:'instant'});
  }

  function photoClip(rect) {
    const container = thumbnailViewport(source);
    if (!container) return 'inset(0% 0% 0% 0%)';
    const viewport = container.getBoundingClientRect();
    const left = parseFloat(rect.left), top = parseFloat(rect.top);
    const width = parseFloat(rect.width), height = parseFloat(rect.height);
    const percent = (distance, size) => Math.max(0, Math.min(100, 100 * distance / size)) + '%';
    return 'inset(' + [
      percent(viewport.top - top, height), percent(left + width - viewport.right, width),
      percent(top + height - viewport.bottom, height), percent(viewport.left - left, width),
    ].join(' ') + ')';
  }

  function photoKeyframes(from, to, fromClip, fadeInPlace) {
    const targetWidth = parseFloat(to.width);
    const targetHeight = parseFloat(to.height);
    const scaleX = parseFloat(from.width) / targetWidth;
    const scaleY = parseFloat(from.height) / targetHeight;
    if (!transformPhoto || !Number.isFinite(scaleX) || !Number.isFinite(scaleY) ||
        scaleX <= 0 || scaleY <= 0) return null;
    const x = parseFloat(from.left) - parseFloat(to.left);
    const y = parseFloat(from.top) - parseFloat(to.top);
    const [radiusX, radiusY = radiusX] = from.borderRadius.split('/').map(parseFloat);
    const [endX, endY = endX] = to.borderRadius.split('/').map(parseFloat);
    const frames = sampleScale(scaleX, scaleY).sort((a, b) => a - b).map(offset => ({
      offset,
      borderRadius: `${interpolate(radiusX, endX, offset) / interpolate(scaleX, 1, offset)}px / ${interpolate(radiusY, endY, offset) / interpolate(scaleY, 1, offset)}px`,
    }));
    Object.assign(frames[0], {
      transform: `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})`, clipPath: fromClip,
    });
    Object.assign(frames.at(-1), {
      transform: 'none',
      clipPath: fadeInPlace ? fromClip : closing ? photoClip(to) : 'inset(0% 0% 0% 0%)',
    });
    return frames;
  }

  const interpolate = (from, to, progress) => from + (to - from) * progress;
  function sampleScale(...scales) {
    const offsets = new Set([0, 1]);
    for (const start of scales) {
      const end = Math.max(start, 1);
      for (let scale = Math.min(start, 1) * 1.12; scale < end; scale *= 1.12) {
        offsets.add((scale - start) / (1 - start));
      }
    }
    return [...offsets];
  }

  function animatePhoto(from, to, motionTiming) {
    const width = parseFloat(to.width);
    const height = parseFloat(to.height);
    const { width: photoWidth, height: photoHeight } = photoSize;
    image.style.width = photoWidth + 'px';
    image.style.height = photoHeight + 'px';
    const startX = parseFloat(from.width) / parseFloat(to.width);
    const startY = parseFloat(from.height) / parseFloat(to.height);
    // Counteract the frame's unequal scales so the thumbnail crop can open
    // into a full photo without stretching the subject or laying it out per frame.
    const offsets = sampleScale(startX, startY);
    const [startPadding, endPadding] = photoPadding = [parseFloat(from.padding) * 2, parseFloat(to.padding) * 2];
    const startRatio = (width * startX - startPadding) / photoWidth - (height * startY - startPadding) / photoHeight;
    const endRatio = (width - endPadding) / photoWidth - (height - endPadding) / photoHeight;
    if (startRatio * endRatio < 0) offsets.push(startRatio / (startRatio - endRatio));
    const frames = offsets.sort((a, b) => a - b).map(offset => {
      const x = startX + (1 - startX) * offset;
      const y = startY + (1 - startY) * offset;
      const padding = interpolate(startPadding, endPadding, offset);
      const cover = Math.max((width * x - padding) / photoWidth, (height * y - padding) / photoHeight);
      return {offset, transform: `translate(-50%, -50%) scale(${cover / x}, ${cover / y})`};
    });
    return image.animate(frames, motionTiming);
  }

  function thumbnailOpacity(thumbnail) {
    let opacity = 1;
    for (let element = thumbnail; element; element = element.parentElement) {
      opacity *= Number(getComputedStyle(element).opacity);
    }
    return opacity;
  }

  function move(to, { initialFrom, initialOpacity, reversing = false, fadeInPlace = false } = {}) {
    const current = getComputedStyle(frame);
    const from = initialFrom ?? geometry(frame.getBoundingClientRect(), current.borderRadius, current.paddingTop);
    // Border radius is measured before the transform. Convert it to visual
    // pixels so reversing mid-flight preserves the currently painted corners.
    if (transformPhoto && !initialFrom && current.transform !== 'none') {
      const [x, y = x] = current.borderTopLeftRadius.split(' ').map(parseFloat);
      const radiusX = x * parseFloat(from.width) / parseFloat(current.width);
      const radiusY = y * parseFloat(from.height) / parseFloat(current.height);
      from.borderRadius = `${radiusX}px / ${radiusY}px`;
      const progress = imageMotion?.effect.getComputedTiming().progress;
      if (progress != null) from.padding = `${interpolate(...photoPadding, progress) / 2}px`;
    }
    const photoFrames = photoKeyframes(from, to, transformPhoto && initialFrom ? photoClip(from) :
      current.clipPath === 'none' ? 'inset(0% 0% 0% 0%)' : current.clipPath, fadeInPlace);
    const fromSurface = initialFrom ? thumbnailStyle : surfaceStyle(frame);
    const toSurface = closing ? thumbnailStyle : previewStyle;
    if (photoFrames) {
      photoFrames[0].backgroundColor = fromSurface.backgroundColor;
      photoFrames.at(-1).backgroundColor = toSurface.backgroundColor;
    }
    const frames = photoFrames ?? [{ ...from, ...fromSurface }, { ...to, ...toSurface }];
    frames[0].opacity = initialOpacity ?? Number(current.opacity);
    frames.at(-1).opacity = fadeInPlace ? 0 : closing ? thumbnailOpacity(source) : 1;
    const fromShade = initialFrom ? 0 : Number(getComputedStyle(shade).opacity);
    const toShade = closing ? 0 : 1;
    const rimStyle = getComputedStyle(rim);
    const fromRim = initialFrom ? 1 : Number(rimStyle.opacity);
    const toRim = closing && !fadeInPlace ? 1 : 0;
    const rimWidth = parseFloat(rim.style.borderWidth);
    const photoRimFrames = photoFrames?.map(({offset}) => {
      const scaleX = interpolate(parseFloat(from.width) / parseFloat(to.width), 1, offset);
      const scaleY = interpolate(parseFloat(from.height) / parseFloat(to.height), 1, offset);
      return {offset, borderWidth: `${rimWidth / scaleY}px ${rimWidth / scaleX}px`};
    });
    if (photoRimFrames) {
      photoRimFrames[0].opacity = fromRim;
      photoRimFrames.at(-1).opacity = toRim;
    }
    const currentButton = getComputedStyle(closeButton);
    const start = initialFrom ? buttonPose(from, 0, .85) : {
      left: currentButton.left, top: currentButton.top, opacity: currentButton.opacity,
      scale: currentButton.scale === 'none' ? 1 : currentButton.scale,
    };
    const end = buttonPose(to, toShade, closing ? .85 : 1);
    const motionTiming = timing(closing);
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
    imageMotion = frame.animate(frames, motionTiming);
    shadeMotion = shade.animate([{ opacity: fromShade }, { opacity: toShade }], motionTiming);
    rimMotion = rim.animate(photoRimFrames ?? [{opacity: fromRim}, {opacity: toRim}], motionTiming);
    if (source.previewText) animateTextLayer(text, !closing, motionTiming, !!initialFrom);
    else if (photoFrames) {
      mediaMotion?.cancel();
      mediaMotion = animatePhoto(from, to, motionTiming);
    } else if (player || source.previewFile) {
      const media = player ?? image;
      const filter = getComputedStyle(media).filter;
      mediaMotion?.cancel();
      mediaMotion = media.animate(
        [{ filter }, { filter: 'blur(1px)', offset: .5 }, { filter: 'blur(0px)' }],
        motionTiming
      );
    }
    if (thumbnailContent) animateTextLayer(thumbnailContent, closing, motionTiming, !!initialFrom);
    animateAccent(motionTiming, !!initialFrom);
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
    if (pendingTrigger === trigger) return;
    stopThumbnailScroll(trigger);
    const attempt = ++request;
    pendingTrigger = trigger;
    let content;
    try {
      if (trigger.previewText) content = await trigger.previewText();
      else {
        await thumbnail.decode();
        if (attempt !== request || !trigger.isConnected) return;
        image.src = thumbnail.currentSrc || thumbnail.src;
        image.alt = thumbnail.alt;
        // The thumbnail can be decoded while the separate preview image
        // still has no pixels ready to paint.
        await image.decode();
      }
    } catch { return; }
    finally { if (attempt === request) pendingTrigger = undefined; }
    if (attempt !== request || dialog.open || !trigger.isConnected) return;
    source = trigger;
    closing = false;
    dialog.toggleAttribute('data-text', Boolean(trigger.previewText));
    dialog.toggleAttribute('data-note', trigger.dataset.kind === 'note');
    text.textContent = content ?? '';
    text.scrollTop = 0;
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
    stopThumbnailScroll(source);
    thumbnailStyle = surfaceStyle(trigger);
    previewStyle = surfaceStyle(frame);
    const from = thumbnailGeometry();
    const initialOpacity = thumbnailOpacity(source);
    transformPhoto = Boolean(!trigger.previewText && !trigger.previewFile && thumbnail?.naturalWidth);
    dialog.toggleAttribute('data-photo', transformPhoto);
    hidePreviewThumbnails();
    thumbnailObserver.observe(document.querySelector('#chat-panel'), {childList:true,subtree:true});
    dialog.showModal();
    if (broadcast) window.workspaceMirror?.set('image-preview', source.dataset.imageId);
    move(fullSize(), { initialFrom: from, initialOpacity }).finished.catch(() => {});
    if (trigger.previewFile) {
      player = document.createElement('video');
      player.controls = true; player.playsInline = true;
      player.hidden = true;
      player.poster = image.src;
      player.addEventListener('loadeddata', event => {
        if (player !== event.currentTarget) return;
        player.hidden = false;
        dialog.setAttribute('data-video-ready', '');
      }, { once: true });
      videoURL = URL.createObjectURL(trigger.previewFile);
      player.src = videoURL;
      frame.insertBefore(player, rim);
      player.play().catch(() => {});
    }
  }

  async function dismiss(broadcast = true) {
    ++request;
    pendingTrigger = undefined;
    if (!dialog.open || closing) return;
    const reversing = imageMotion?.playState === 'running';
    closing = true;
    closeButton.setAttribute('aria-label', 'Reopen preview');
    resumeVideo = !!player && !player.paused;
    player?.pause();
    if (broadcast) window.workspaceMirror?.set('image-preview', null);
    // Finish the entrance while the tile is still hidden, leaving a stationary
    // landing target even when the user immediately closes a fresh capture.
    for (const animation of source.closest('.study-capture-thumb')?.getAnimations() ?? []) {
      if (animation.id === 'capture-tile-entrance') animation.finish();
    }
    const current = getComputedStyle(frame);
    const rect = source.getBoundingClientRect();
    const viewport = thumbnailViewport(source)?.getBoundingClientRect();
    const hasLanding = source.isConnected && rect.width > 0 && rect.height > 0 &&
      rect.right > Math.max(0, viewport?.left ?? 0) &&
      rect.left < Math.min(innerWidth, viewport?.right ?? innerWidth) &&
      rect.bottom > Math.max(0, viewport?.top ?? 0) &&
      rect.top < Math.min(innerHeight, viewport?.bottom ?? innerHeight);
    const to = hasLanding ? thumbnailGeometry() : geometry(frame.getBoundingClientRect(), current.borderRadius, current.paddingTop);
    const motion = move(to, { reversing, fadeInPlace: !hasLanding });
    try { await Promise.all([motion.finished, shadeMotion.finished]); } catch { return; }
    if (!closing || motion !== imageMotion) return;
    if (player) {
      player.remove(); player.removeAttribute('src'); player.load();
      URL.revokeObjectURL(videoURL); player = undefined;
    }
    dialog.close();
    dialog.removeAttribute('data-video-ready');
    thumbnailObserver.disconnect();
    for (const thumbnail of obscuredThumbnails) thumbnail.classList.remove('attachment-preview-source');
    obscuredThumbnails.clear();
    accentFade?.cancel();
    thumbnailAccent?.remove();
    thumbnailAccent = undefined;
    closeButton.setAttribute('aria-label', 'Close preview');
    thumbnailContent?.remove();
    thumbnailContent = undefined;
    for (const animation of text.getAnimations()) animation.cancel();
    image.removeAttribute('src');
    mediaMotion?.cancel();
    image.style.width = '';
    image.style.height = '';
    window.dispatchEvent(new Event('attachment-preview-closed'));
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
    if (transformPhoto) {
      mediaMotion?.cancel();
      mediaMotion = animatePhoto(destination, destination, {duration:0,fill:'both'});
    }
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
