import { createDialKit, createDialRoot } from './dialkit-2.2.1.js';

const style = document.documentElement.style;
const easing = { _collapsed: true, x1: [0.2, 0, 1, 0.01], y1: [0.8, 0, 1, 0.01], x2: [0, 0, 1, 0.01], y2: [1, 0, 1, 0.01] };
const imageMotion = createDialKit('Image preview motion', {
  scaleUpMs: [400, 50, 1200, 10],
  scaleBackMs: [240, 50, 1200, 10],
  scaleUpEasing: easing,
  scaleBackEasing: easing,
  backdropBlur: [8, 0, 24, 1],
}, { id: 'image-preview-motion', persist: true });
function applyImageMotion({ scaleUpMs, scaleBackMs, scaleUpEasing, scaleBackEasing, backdropBlur }) {
  style.setProperty('--image-preview-open-duration', scaleUpMs + 'ms');
  style.setProperty('--image-preview-close-duration', scaleBackMs + 'ms');
  for (const [direction, {x1, y1, x2, y2}] of [['open', scaleUpEasing], ['close', scaleBackEasing]]) {
    style.setProperty('--image-preview-' + direction + '-easing', `cubic-bezier(${x1}, ${y1}, ${x2}, ${y2})`);
  }
  style.setProperty('--image-motion-backdrop-filter', backdropBlur ? `blur(${backdropBlur}px)` : 'none');
}

const shimmer = createDialKit('Progress shimmer', {
  loopMs: [1200, 600, 4000, 50],
  bandWidth: [27, 4, 60, 1],
  brightness: [90, 0, 100, 1],
}, { id: 'progress-shimmer', persist: true });
function applyShimmer({ loopMs, bandWidth, brightness }) {
  style.setProperty('--progress-shimmer-duration', loopMs + 'ms');
  style.setProperty('--progress-shimmer-half-width', bandWidth / 2 + '%');
  style.setProperty('--progress-shimmer-brightness', brightness + '%');
}

imageMotion.subscribe(applyImageMotion);
shimmer.subscribe(applyShimmer);
applyImageMotion(imageMotion.getValues());
applyShimmer(shimmer.getValues());
createDialRoot({ position: 'bottom-right', defaultOpen: true, versions: 'menu' });
