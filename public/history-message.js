(() => {
  const markdown = window.markdownit({html: false, breaks: true}).disable(['image']);
  const imageURLs = new Map();
  window.loadHistoryImage = async (img, attachment) => {
    const query = new URLSearchParams({submission: attachment.submissionId, id: attachment.id});
    const key = query.toString();
    if (!imageURLs.has(key)) {
      imageURLs.set(key, window.kitFetch('/api/history-image?' + key)
        .then(response => {
          if (!response.ok) throw Error('Image unavailable');
          return response.blob();
        }).then(blob => URL.createObjectURL(blob)));
    }
    try { img.src = await imageURLs.get(key); }
    catch { imageURLs.delete(key); img.alt = attachment.name + ' unavailable'; }
  };

  function disclosure(label, target) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'history-disclosure';
    button.textContent = label;
    button.setAttribute('aria-controls', target.id);
    button.setAttribute('aria-expanded', 'false');
    return button;
  }

  function appendGallery(node, message, imageLink) {
    const items = [...(message.images || []), ...(message.notes || [])];
    const grid = document.createElement('div');
    grid.className = 'study-message-images';
    grid.id = 'history-images-' + message.id;
    node.append(grid);
    const overflow = items.length - 4;
    const collapse = disclosure('Show fewer images', grid);
    collapse.hidden = true;
    function draw(expanded) {
      const tiles = (expanded ? items : items.slice(0, 4)).map(imageLink);
      if (!expanded && overflow > 0) {
        const cover = disclosure('+' + overflow, grid);
        cover.className = 'history-image-count';
        cover.setAttribute('aria-label', 'Show ' + overflow + ' more ' + (overflow === 1 ? 'image' : 'images'));
        cover.onclick = () => { draw(true); grid.children[3].focus({preventScroll:true}); };
        const stack = document.createElement('div');
        stack.className = 'history-image-stack';
        tiles[3].inert = true;
        stack.append(tiles[3], cover);
        tiles[3] = stack;
      }
      grid.replaceChildren(...tiles);
      collapse.hidden = !expanded;
      collapse.setAttribute('aria-expanded', String(expanded));
    }
    draw(false);
    if (overflow > 0) {
      collapse.onclick = () => { draw(false); grid.querySelector('.history-image-count').focus({preventScroll:true}); };
      node.append(collapse);
    }
  }

  function colorSentReferences(body) {
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const text of nodes) {
      if (text.parentElement.closest('a, code, pre')) continue;
      const pattern = /\[(?:Image|Video|Text|Copy|Link|File|[A-Z0-9]{1,16}) \d+(?:: [^\]]*)?\]/g;
      const parts = document.createDocumentFragment();
      let offset = 0;
      for (const match of text.data.matchAll(pattern)) {
        const token = document.createElement('span');
        token.className = 'sent-reference';
        token.textContent = match[0];
        parts.append(text.data.slice(offset, match.index), token);
        offset = match.index + match[0].length;
      }
      if (offset) { parts.append(text.data.slice(offset)); text.replaceWith(parts); }
    }
  }

  function readerBody(source, message, imageLink) {
    const body = source.querySelector('.history-markdown').cloneNode(true);
    const referenced = new Set();
    const items = [...(message.images || []), ...(message.notes || [])];
    const byReference = new Map(items.map(item => [
      item.token || AnnotationModel.reference(item), item,
    ]));
    const thumbnail = new Map([...source.querySelectorAll('.study-message-images button[data-image-id]:has(img)')]
      .map(button => [button.dataset.imageId, button.querySelector('img')]));
    const isLinkNote = item => item.kind === 'note' && AnnotationModel.labelPrefix(item) === 'Link';
    const inlineTile = item => {
      if (isLinkNote(item)) {
        const quote = document.createElement('blockquote');
        quote.className = 'history-link-quote';
        Object.assign(quote.dataset, {kind:'note',imageId:item.id});
        quote.previewText = () => item.text;
        const preview = document.createElement('button');
        preview.type = 'button';
        preview.className = 'composer-note-preview';
        preview.setAttribute('aria-label', 'Preview ' + AnnotationModel.label(item));
        preview.setAttribute('aria-haspopup', 'dialog');
        preview.textContent = item.text;
        preview.onclick = () => window.openAttachmentPreview(quote);
        quote.append(preview);
        return quote;
      }
      const known = thumbnail.get(item.id);
      return imageLink(known?.naturalWidth ? {...item,width:known.naturalWidth,height:known.naturalHeight} : item);
    };
    for (const token of body.querySelectorAll('.sent-reference')) {
      const item = byReference.get(token.textContent);
      if (!item) continue;
      const tile = inlineTile(item);
      const paragraph = isLinkNote(item) && token.closest('p');
      if (paragraph) {
        const rest = document.createRange();
        rest.setStartAfter(token);
        rest.setEnd(paragraph, paragraph.childNodes.length);
        const tail = paragraph.cloneNode(false);
        tail.append(rest.extractContents());
        token.remove();
        paragraph.after(tile);
        if (tail.textContent.trim() || tail.querySelector('button')) tile.after(tail);
        if (!paragraph.textContent.trim() && !paragraph.querySelector('button')) paragraph.remove();
      } else token.replaceWith(tile);
      referenced.add(item.id);
    }
    // Older messages can have images without a reference in the transcript.
    for (const item of items) if (!referenced.has(item.id)) body.append(inlineTile(item));
    return body;
  }

  function bindInlineReader(node, viewport, toggle, message, imageLink) {
    const excerpt = viewport.firstElementChild;
    const gallery = node.querySelector('.study-message-images');
    const galleryToggle = gallery?.nextElementSibling?.matches('.history-disclosure') ? gallery.nextElementSibling : null;
    let expanded = false, motion;
    toggle.onclick = () => {
      const {height:from,width} = node.getBoundingClientRect();
      motion?.cancel();
      expanded = !expanded;
      if (expanded) node.style.width = width + 'px';
      const body = expanded ? readerBody(node, message, imageLink) : excerpt;
      if (gallery) gallery.toggleAttribute('data-inline-hidden', expanded);
      galleryToggle?.toggleAttribute('data-inline-hidden', expanded);
      viewport.toggleAttribute('data-inline-expanded', expanded);
      viewport.replaceChildren(body);
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.setAttribute('aria-label', expanded ? 'Collapse message' : 'Read more');
      toggle.classList.toggle('history-inline-close', expanded);
      if (expanded) {
        const composerTab = document.querySelector('#composer-expand');
        toggle.replaceChildren(...Array.from(composerTab.children, svg => svg.cloneNode(true)));
      } else {
        toggle.textContent = 'Read more';
      }
      const settle = () => {
        node.classList.remove('history-inline-motion');
        if (!expanded) node.style.width = '';
      };
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const to = node.getBoundingClientRect().height;
        node.classList.add('history-inline-motion');
        const options = {duration: expanded ? 300 : 220, easing:'cubic-bezier(.2,.8,0,1)'};
        motion = node.animate([{height:from+'px'}, {height:to+'px'}], options);
        motion.onfinish = settle;
        body.animate([{opacity:.55,filter:'blur(2px)'},{opacity:1,filter:'blur(0px)'}], options);
      } else settle();
    };
  }

  window.createHistoryMessage = (message, imageLink) => {
    const node = document.createElement('div');
    node.className = 'chat-message ' + (message.role === 'assistant' ? 'assistant' : 'user');
    if (message.images?.length || message.notes?.length) appendGallery(node, message, imageLink);
    if (message.text) {
      const body = document.createElement('div');
      body.className = 'history-markdown';
      body.innerHTML = markdown.render(AnnotationModel.convertNoteReferences(message.text, message.notes || [], false));
      if (message.role !== 'assistant') colorSentReferences(body);
      for (const link of body.querySelectorAll('a')) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      if (message.role === 'assistant') {
        node.append(body);
      } else {
        const viewport = document.createElement('div');
        viewport.id = 'history-text-' + message.id;
        viewport.className = 'history-excerpt';
        viewport.append(body);
        const toggle = disclosure('Read more', viewport);
        toggle.hidden = true;
        bindInlineReader(node, viewport, toggle, message, imageLink);
        viewport.addEventListener('focusin', event => {
          if (!viewport.hasAttribute('data-inline-expanded') && event.target.getBoundingClientRect().bottom > viewport.getBoundingClientRect().bottom) toggle.click();
        });
        node.append(viewport, toggle);
      }
    }
    return node;
  };

  function measureExcerpts() {
    for (const viewport of document.querySelectorAll('.history-excerpt')) {
      if (viewport.hasAttribute('data-inline-expanded')) continue;
      const limit = parseFloat(getComputedStyle(viewport).lineHeight) * 8;
      const truncated = viewport.firstElementChild.getBoundingClientRect().height > limit + .5;
      viewport.toggleAttribute('data-truncated', truncated);
      viewport.nextElementSibling.hidden = !truncated;
    }
  }
  window.measureHistoryExcerpts = measureExcerpts;
  new ResizeObserver(measureExcerpts).observe(document.querySelector('#chat-messages'));
  document.fonts.ready.then(measureExcerpts);
})();
