(() => {
  const root = document.documentElement;
  const lightStyles = document.getElementById('light-theme');
  const requested = new URLSearchParams(location.search).get('theme');
  let saved;
  try { saved = localStorage.getItem('smart-dictation-theme'); } catch {}
  const theme = requested === 'light' || requested === 'dark' ? requested : saved;
  function apply(next) {
    root.dataset.workspaceTheme = next;
    lightStyles.media = next === 'light' ? 'all' : 'not all';
    try { localStorage.setItem('smart-dictation-theme', next); } catch {}
    dispatchEvent(new CustomEvent('smart-dictation-theme', { detail: next }));
  }
  apply(theme === 'light' ? 'light' : 'dark');
  window.toggleSmartDictationTheme = () => apply(root.dataset.workspaceTheme === 'dark' ? 'light' : 'dark');
  addEventListener('keydown', event => {
    if (event.repeat || event.key.toLowerCase() !== 'l' || event.shiftKey || event.ctrlKey || (!event.metaKey && !event.altKey)) return;
    event.preventDefault();
    window.toggleSmartDictationTheme();
  }, true);
})();
