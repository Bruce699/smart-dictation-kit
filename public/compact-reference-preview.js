(() => {
  const input = document.querySelector('#chat-input');
  const viewport = document.querySelector('#composer-input-viewport');
  const layer = document.createElement('div');
  layer.id = 'compact-reference-layer';
  layer.setAttribute('aria-hidden', 'true');
  viewport.prepend(layer);

  const properties = [
    'fontFamily', 'fontSize', 'fontStyle', 'fontWeight', 'lineHeight', 'letterSpacing',
    'wordSpacing', 'tabSize', 'textAlign', 'textIndent', 'direction', 'padding',
    'whiteSpace', 'overflowWrap', 'wordBreak', 'fontKerning', 'fontFeatureSettings',
  ];
  let lastText, lastTypes;

  function positionLayer() {
    viewport.toggleAttribute('data-overflow-top', input.scrollTop > 1);
    viewport.toggleAttribute('data-overflow-bottom', input.scrollHeight - input.clientHeight - input.scrollTop > 1);
    layer.style.transform = 'translate(' + -input.scrollLeft + 'px,' + -input.scrollTop + 'px)';
  }

  function refresh(anchor) {
    const items = [...window.studyModel.images, ...window.studyModel.notes];
    const types = new Map(items.map(item => [AnnotationModel.reference(item), item]));
    const key = JSON.stringify(items.map(item => [item.id, item.kind, AnnotationModel.reference(item)]));
    const text = input.value;
    if (text !== lastText || key !== lastTypes) {
      lastText = text;
      lastTypes = key;
      let found = false, offset = 0;
      const parts = document.createDocumentFragment();
      if (types.size) {
        const alternatives = [...types.keys()].map(token => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        for (const match of text.matchAll(new RegExp(alternatives.join('|'), 'g'))) {
          parts.append(text.slice(offset, match.index));
          const reference = document.createElement('span');
          reference.dataset.kind = types.get(match[0]).kind;
          reference.dataset.imageId = types.get(match[0]).id;
          reference.textContent = match[0];
          parts.append(reference);
          offset = match.index + match[0].length;
          found = true;
        }
      }
      parts.append(text.slice(offset));
      if (text.endsWith('\n')) parts.append('\u200b');
      layer.replaceChildren(parts);
      layer.hidden = !found;
      input.toggleAttribute('data-colored-references', found);
    }
    const computed = getComputedStyle(input);
    for (const property of properties) layer.style[property] = computed[property];
    layer.style.width = input.clientWidth + 'px';
    if (anchor === Infinity) input.scrollTop = input.scrollHeight;
    else if (Number.isFinite(anchor)) {
      // Measure the corresponding wrapped line with the same type and width as the textarea.
      const hidden = layer.hidden;
      layer.hidden = false;
      const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
      let node, remaining = anchor;
      while ((node = walker.nextNode())) {
        if (remaining < node.length) break;
        remaining -= node.length;
      }
      if (node) {
        const range = document.createRange();
        range.setStart(node, remaining);
        range.setEnd(node, remaining + 1);
        const top = range.getBoundingClientRect().top - layer.getBoundingClientRect().top;
        const lineHeight = parseFloat(computed.lineHeight);
        input.scrollTop = Math.floor(top / lineHeight) * lineHeight;
      } else input.scrollTop = anchor ? input.scrollHeight : 0;
      layer.hidden = hidden;
    }
    positionLayer();
  }

  const tray = document.querySelector('#chat-attachments');
  const mirror = window.workspaceMirror;
  function updateTrayEdges() {
    tray.toggleAttribute('data-overflow-left', tray.scrollLeft > 0.5);
    tray.toggleAttribute('data-overflow-right', tray.scrollWidth - tray.clientWidth - tray.scrollLeft > 0.5);
  }
  tray.addEventListener('scroll', updateTrayEdges, { passive: true });
  new ResizeObserver(updateTrayEdges).observe(tray);
  new MutationObserver(updateTrayEdges).observe(tray, { childList: true });

  function selectImage(id, local, reveal = local) {
    const buttons = tray.querySelectorAll('.study-capture-image');
    for (const button of buttons) {
      const selected = button.dataset.imageId === id;
      button.toggleAttribute('data-selected', selected);
      if (!selected || !reveal) continue;
      const bounds = tray.getBoundingClientRect();
      const tile = button.getBoundingClientRect();
      const style = getComputedStyle(tray);
      const scale = bounds.width / tray.offsetWidth;
      const left = (tile.left - bounds.left) / scale - parseFloat(style.paddingLeft);
      const right = (tile.right - bounds.right) / scale + parseFloat(style.paddingRight);
      // Reveal clipped tiles at the nearest edge. Give an already visible
      // reference a centered position when the tray has room to scroll.
      const delta = left < 0 ? left : right > 0 ? right : (left + right) / 2;
      if (Math.abs(delta) > 0.5) tray.scrollBy({
        left: delta, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    }
    if (local) mirror?.set('selected-attachment', id);
  }
  mirror?.on('selected-attachment', id => selectImage(id, false));
  tray.addEventListener('click', event => {
    const button = event.target.closest('.study-capture-image');
    if (button) selectImage(button.dataset.imageId, true, false);
  });
  // Hit-test the painted fragments so wrapped references remain editable text.
  let pressedReference;
  function referenceAt(event) {
    if (layer.hidden) return;
    for (const token of layer.querySelectorAll('[data-image-id]')) {
      if (Array.from(token.getClientRects()).some(rect =>
        event.clientX >= rect.left && event.clientX < rect.right &&
        event.clientY >= rect.top && event.clientY < rect.bottom)) return token.dataset.imageId;
    }
  }
  input.addEventListener('pointerdown', event => {
    pressedReference = event.button === 0 ? referenceAt(event) : undefined;
  });
  input.addEventListener('pointercancel', () => { pressedReference = undefined; });
  input.addEventListener('click', event => {
    const id = pressedReference || referenceAt(event);
    pressedReference = undefined;
    selectImage(input.selectionStart === input.selectionEnd ? id ?? null : null, true);
  });
  input.addEventListener('scroll', positionLayer, { passive: true });
  new ResizeObserver(refresh).observe(input);
  window.refreshCompactReferences = refresh;
  refresh();
})();
