(() => {
  const { parentOrigin, httpStatus } = window.liveAnnotationProject;
  const send = (type, detail = {}, transfer = []) => {
    parent.postMessage({ type, ...detail }, parentOrigin, transfer);
  };
  addEventListener('click', event => {
    if (event.isTrusted) send('kit-project-click');
  }, true);
  let entryFailed = false, capturesInProgress = 0;
  addEventListener('pagehide', () => send('kit-project-loading'));
  addEventListener('pageshow', event => { if (event.persisted && !entryFailed && httpStatus < 400) send('kit-project-ready'); });
  addEventListener('error', event => {
    if (event.target instanceof HTMLScriptElement && event.target.type === 'module') {
      entryFailed = true;
      send('kit-project-error', { status: 'module' });
    }
  }, true);
  addEventListener('load', () => {
    if (httpStatus >= 400) send('kit-project-error', { status: httpStatus });
    else if (!entryFailed) {
      send('kit-project-ready');
      watchStaticProject().catch(() => {});
    }
  }, { once: true });

  // File servers have no HMR client. A Last-Modified document is the signal
  // to poll its HTML and entry assets without navigating the outer workspace.
  async function watchStaticProject() {
    async function revision(url) {
      const response = await fetch(url, {method:'HEAD', cache:'no-store', signal:AbortSignal.timeout(3000)});
      if (!response.ok) return null;
      const modified = response.headers.get('last-modified');
      const etag = response.headers.get('etag');
      return modified || etag ? {modified, key:[modified, etag, response.headers.get('content-length')].join('|')} : null;
    }
    const page = location.href;
    const initial = await revision(page);
    if (!initial?.modified) return;
    const entries = [...document.querySelectorAll('script[src], link[rel="stylesheet"][href]')]
      .map(element => new URL(element.src || element.href))
      .filter(url => url.origin === location.origin && !url.pathname.startsWith('/__live_annotation__/'));
    const urls = [page, ...new Set(entries.map(url => url.href))];
    const read = url => revision(url).catch(() => null);
    const revisions = [initial, ...await Promise.all(urls.slice(1).map(read))].map(state => state?.key);
    async function check() {
      if (!document.hidden && !capturesInProgress) {
        const current = await Promise.all(urls.map(read));
        if (current.some((state, index) => state && revisions[index] && state.key !== revisions[index])) {
          if (capturesInProgress) {
            setTimeout(check, 1200);
            return;
          }
          location.reload();
          return;
        }
        current.forEach((state, index) => { if (state) revisions[index] = state.key; });
      }
      setTimeout(check, 1200);
    }
    setTimeout(check, 1200);
  }
  function scrollAt(target, delta, horizontal) {
    if (!delta) return;
    const property = horizontal ? 'scrollLeft' : 'scrollTop';
    const size = horizontal ? 'scrollWidth' : 'scrollHeight';
    const visible = horizontal ? 'clientWidth' : 'clientHeight';
    const direction = horizontal ? 'left' : 'top';
    const viewport = document.scrollingElement;
    for (let node = target; node && node !== viewport; node = node.parentElement) {
      const overflow = horizontal ? getComputedStyle(node).overflowX : getComputedStyle(node).overflowY;
      if (overflow !== 'auto' && overflow !== 'scroll') continue;
      if (delta < 0 ? node[property] > 0 : node[property] < node[size] - node[visible] - 1) {
        node.scrollBy({ [direction]: delta, behavior: 'instant' });
        return;
      }
    }
    window.scrollBy({ [direction]: delta, behavior: 'instant' });
  }
  addEventListener('message', async event => {
    if (event.source !== parent || event.origin !== parentOrigin) return;
    const { type, id, x, y, deltaX, deltaY, deltaMode, shiftKey, altKey, scale } = event.data ?? {};
    if (type === 'kit-theme' && document.querySelector('meta[name="smart-dictation-theme"][content="follow"]')) {
      const {theme} = event.data;
      if (theme === 'light' || theme === 'dark') document.documentElement.style.colorScheme = theme;
      return;
    }
    if (type === 'kit-scroll') {
      const target = document.elementFromPoint(x, y) ?? document.documentElement;
      const wheel = new WheelEvent('wheel', {
        bubbles: true, cancelable: true, composed: true,
        clientX: x, clientY: y, deltaX, deltaY, deltaMode, shiftKey, altKey,
      });
      if (target.dispatchEvent(wheel)) {
        const horizontal = shiftKey && !deltaX;
        const unit = deltaMode === 1 ? 16 : 1;
        scrollAt(target, (horizontal ? deltaY : deltaX) * (deltaMode === 2 ? innerWidth : unit), true);
        scrollAt(target, (horizontal ? 0 : deltaY) * (deltaMode === 2 ? innerHeight : unit), false);
      }
      return;
    }
    if (type !== 'kit-capture') return;
    capturesInProgress++;
    try {
      const render = html2canvas(document.documentElement, {
        x: scrollX, y: scrollY, scrollX, scrollY,
        width: innerWidth, height: innerHeight, windowWidth: innerWidth, windowHeight: innerHeight,
        scale, logging: false, imageTimeout: 8000,
        onclone: () => { send('kit-copied', { id }); },
      });
      const bitmap = await createImageBitmap(await render);
      try { send('kit-image', { id, bitmap }, [bitmap]); }
      catch (error) { bitmap.close(); throw error; }
    } catch { send('kit-capture-failed', { id }); }
    finally { capturesInProgress--; }
  });
  addEventListener('keydown', event => {
    if (event.repeat || (event.code !== 'KeyL' && event.key.toLowerCase() !== 'l') || event.shiftKey || event.ctrlKey || !(event.metaKey || event.altKey)) return;
    event.preventDefault();
    send('kit-toggle-theme');
  }, true);
})();
