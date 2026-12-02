(() => {
  const root = document.documentElement;
  const lightStyles = document.getElementById('light-theme');
  const requested = new URLSearchParams(location.search).get('theme');
  const system = matchMedia('(prefers-color-scheme: dark)');
  const systemTheme = () => system.matches ? 'dark' : 'light';
  const storageKey = 'smart-dictation-theme-override';
  let override;
  try { override = localStorage.getItem(storageKey); } catch {}
  if (override !== 'dark' && override !== 'light') override = null;
  if (requested === 'light' || requested === 'dark') override = requested;

  function apply(next) {
    root.dataset.workspaceTheme = next;
    lightStyles.media = next === 'light' ? 'all' : 'not all';
    dispatchEvent(new CustomEvent('smart-dictation-theme', { detail: next }));
  }
  apply(override ?? systemTheme());
  system.addEventListener('change', () => { if (!override) apply(systemTheme()); });
  window.toggleSmartDictationTheme = () => {
    const next = root.dataset.workspaceTheme === 'dark' ? 'light' : 'dark';
    override = next === systemTheme() ? null : next;
    try {
      if (override) localStorage.setItem(storageKey, override);
      else localStorage.removeItem(storageKey);
    } catch {}
    apply(next);
  };
  addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('#kit-theme-toggle');
    const update = () => { button.textContent = root.dataset.workspaceTheme === 'dark' ? 'Light mode' : 'Dark mode'; };
    button.addEventListener('click', window.toggleSmartDictationTheme);
    addEventListener('smart-dictation-theme', update);
    update();
  });
  addEventListener('keydown', event => {
    if (event.repeat || (event.code !== 'KeyL' && event.key.toLowerCase() !== 'l') || event.shiftKey || event.ctrlKey || !(event.metaKey || event.altKey)) return;
    event.preventDefault();
    window.toggleSmartDictationTheme();
  }, true);
})();
