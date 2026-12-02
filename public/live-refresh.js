(() => {
  if (window.smartDictationKit.autoRefresh === false) return;

  const interval = 2500;
  const shellStateKey = 'smart-dictation-shell-refresh';
  const workspace = document.querySelector('#video-workspace');
  const tools = [];
  const vendor = new Set(['markdown-it.min.js', 'dialkit-2.2.1.js', 'dialkit-2.2.1.css']);
  for (const element of document.querySelectorAll('link[rel="stylesheet"][href], script[src]')) {
    const url = new URL(element.href || element.src);
    if (url.origin !== location.origin || vendor.has(url.pathname.split('/').at(-1))) continue;
    tools.push({url, stylesheet: element.matches('link') ? element : null});
  }
  tools.push({url: new URL('/', location.origin), document: true});

  async function refreshStylesheet(tool) {
    const previous = tool.stylesheet;
    const next = previous.cloneNode(false);
    next.removeAttribute('id');
    next.media = 'not all';
    const url = new URL(tool.url);
    url.searchParams.set('kit-refresh', Date.now());
    next.href = url.href;
    const loaded = new Promise(resolve => {
      next.onload = () => resolve(true);
      next.onerror = () => resolve(false);
    });
    previous.after(next);
    const timeout = AbortSignal.timeout(5000);
    const success = await Promise.race([loaded, new Promise(resolve => {
      timeout.addEventListener('abort', () => resolve(false), {once:true});
    })]);
    if (!success) { next.remove(); return false; }
    next.media = previous.media;
    next.id = previous.id;
    previous.remove();
    tool.stylesheet = next;
    return true;
  }

  let reloadPending = false;
  async function checkTool(tool) {
    const response = await fetch(tool.url, {
      cache: 'no-store',
      headers: tool.etag ? {'If-None-Match': tool.etag} : {},
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return;
    const source = await response.text();
    // The session credential and proxy address can change independently of the shell.
    const content = tool.document
      ? source.replace(/<meta name="study-voice-token"[^>]*><script>window\.smartDictationKit=.*?<\/script>/, '')
      : source;
    if (tool.content !== undefined && content !== tool.content) {
      if (tool.stylesheet) {
        if (!await refreshStylesheet(tool)) return;
        dispatchEvent(new Event('composer-geometry-change'));
      } else reloadPending = true;
    }
    tool.content = content;
    tool.etag = response.headers.get('etag');
  }

  function reloadWhenIdle() {
    if (!reloadPending || !window.kitReloadBlocked || window.kitReloadBlocked()
        || workspace.hasAttribute('data-composer-dragging') || workspace.querySelector('.is-dragging, [data-annotation-gesture]')
        || window.workspaceLocalSite?.capturePending?.()) return false;
    try {
      sessionStorage.setItem(shellStateKey, JSON.stringify({
        width: parseFloat(workspace.style.getPropertyValue('--sidebar-width')),
        anchor: workspace.dataset.composerAnchor,
        collapsed: workspace.hasAttribute('data-sidebar-collapsed'),
      }));
    } catch {}
    location.reload();
    return true;
  }

  async function check() {
    if (!document.hidden) {
      await Promise.allSettled(tools.map(checkTool));
      if (reloadWhenIdle()) return;
    }
    setTimeout(check, interval);
  }
  check();
})();
