(()=>{
const tools=document.createElement('div');tools.id='study-tools';tools.setAttribute('role','toolbar');tools.setAttribute('aria-label','Canvas annotations');tools.dataset.html2canvasIgnore='true';tools.hidden=true;
tools.innerHTML=`
  <button type="button" data-mode="rectangle" aria-label="Drag and select" title="Drag and select" aria-pressed="false">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3.25" y="3.25" width="17.5" height="17.5" rx="2.75" stroke-dasharray="2.7 2.65"/>
    </svg>
  </button>
  <button type="button" data-mode="laser" aria-label="Laser pen" title="Laser pen" aria-pressed="false">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3.5 20.75 14 10.25M11.1 7.5 9.05 5.45M13.85 6.25v-3M16.65 7.5 18.7 5.45M17.9 10.4h3M16.65 13.5l2.05 2.05"/>
    </svg>
  </button>`;
const lens = document.createElement('span');
lens.id = 'study-tool-lens';
lens.inert = true;
lens.setAttribute('aria-hidden', 'true');
tools.prepend(lens);

function moveLens(mode) {
  const button = mode && tools.querySelector(`[data-mode="${mode}"]`);
  lens.style.opacity = button ? '1' : '0';
  if (!button) return;
  const x = button.offsetLeft + (button.offsetWidth - lens.offsetWidth) / 2;
  const y = button.offsetTop + (button.offsetHeight - lens.offsetHeight) / 2;
  lens.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}
const stage = document.querySelector('#video-canvas');
stage.append(tools);
tools.hidden = false;
let selected = null;
const buttons = [...tools.querySelectorAll('button')];
function select(mode, broadcast = false) {
  selected = mode;
  stage.dataset.annotationMode = mode ?? '';
  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  }
  moveLens(mode);
  if (broadcast) window.workspaceMirror?.set('tool', mode);
}
for (const button of buttons) {
  button.addEventListener('click', () => select(selected === button.dataset.mode ? null : button.dataset.mode, true));
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && selected && !document.querySelector('#attachment-preview[open]')) select(null, true);
});
const resizeObserver = new ResizeObserver(() => { if (selected) moveLens(selected); });
resizeObserver.observe(tools);
resizeObserver.observe(lens);
select(null);
window.workspaceMirror?.on('tool', select);
})();
