import { createDialKit } from './dialkit-2.2.1.js';

const layout = createDialKit('Floating composer layout', {
  maxWidth: [300, 220, 512, 1],
  thumbnailSize: [50, 24, 68, 1],
  lightFill: '#ffffff',
  darkFill: '#232323',
  fillOpacity: [100, 0, 100, 1],
}, { id: 'collapsed-composer', persist: true });
addEventListener('floating-composer-resize', ({ detail }) => layout.setValue('maxWidth', detail));

layout.subscribe(({ maxWidth, thumbnailSize, lightFill, darkFill, fillOpacity }) => {
  const style = document.documentElement.style;
  const sizes = {'--collapsed-composer-max-width': maxWidth + 'px', '--collapsed-thumbnail-size': thumbnailSize + 'px'};
  const resized = Object.entries(sizes).some(([property, value]) => style.getPropertyValue(property) !== value);
  for (const [property, value] of Object.entries(sizes)) style.setProperty(property, value);
  style.setProperty('--floating-composer-light-fill', lightFill);
  style.setProperty('--floating-composer-dark-fill', darkFill);
  style.setProperty('--floating-composer-fill-opacity', fillOpacity + '%');
  if (resized) dispatchEvent(new Event('composer-geometry-change'));
});
