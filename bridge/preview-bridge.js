(() => {
  const { parentOrigin, httpStatus } = window.liveAnnotationProject;
  const send = (type, detail = {}, transfer = []) => {
    parent.postMessage({ type, ...detail }, parentOrigin, transfer);
  };
  let entryFailed = false;
  addEventListener('error', event => {
    if (event.target instanceof HTMLScriptElement && event.target.type === 'module') {
      entryFailed = true;
      send('kit-project-error', { status: 'module' });
    }
  }, true);
  addEventListener('load', () => {
    if (httpStatus >= 400) send('kit-project-error', { status: httpStatus });
    else if (!entryFailed) send('kit-project-ready');
  }, { once: true });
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
    try {
      const render = html2canvas(document.documentElement, {
        x: scrollX, y: scrollY, scrollX, scrollY,
        width: innerWidth, height: innerHeight, windowWidth: innerWidth, windowHeight: innerHeight,
        scale, logging: false, imageTimeout: 8000,
      });
      send('kit-copied', { id });
      const bitmap = await createImageBitmap(await render);
      send('kit-image', { id, bitmap }, [bitmap]);
    } catch { send('kit-capture-failed', { id }); }
  });
  addEventListener('keydown', event => {
    if (event.repeat || (event.code !== 'KeyL' && event.key.toLowerCase() !== 'l') || event.shiftKey || event.ctrlKey || !(event.metaKey || event.altKey)) return;
    event.preventDefault();
    send('kit-toggle-theme');
  }, true);
})();
