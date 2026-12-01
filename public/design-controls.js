const locked = {
  "dark": {
    "Pill material": {
      "shadow.spread": 1,
      "shadow.blur": 13,
      "shadow.opacity": 22,
      "shadow.verticalOffset": 6
    },
    "Item tag padding": {
      "bottom": 5
    },
    "Image preview": {
      "backdropBlur": 12,
      "overlayOpacity": 60
    },
    "Expanded scroll cue": {
      "arrowSize": 32,
      "gradientHeight": 72,
      "scrollDuration": 300
    },
    "Text preview": {
      "panel.fill": "#242428ad",
      "scrollThumb.fill": "#82828280",
      "scrollThumb.hover": "#b3b3b3dd",
      "closeButton.fill": "#242428ad",
      "closeButton.hover": "#82828280"
    },
    "Attachment size": {
      "trayThumbnail": 72
    }
  },
  "light": {
    "Pill material": {
      "shadow.blur": 22,
      "shadow.verticalOffset": 6,
      "shadow.opacity": 14,
      "tint.opacity": 86
    }
  }
};

function applyDesign() {
const root = document.documentElement.style;
const light = document.documentElement.dataset.workspaceTheme === 'light';
const canvas = document.querySelector('#video-canvas');
const canvasStyle = canvas.style;

function defaults(schema) {
  return Object.fromEntries(Object.entries(schema).map(([key, value]) => [
    key,
    Array.isArray(value) ? value[0] :
      typeof value === 'object' ? (value.default ?? defaults(value)) : value,
  ]));
}

function controls(name, schema) {
  const fixed = defaults(schema);
  for (const [path, value] of Object.entries(locked[light ? 'light' : 'dark'][name] ?? {})) {
    const keys = path.split('.');
    const property = keys.pop();
    const group = keys.reduce((object, key) => object?.[key], fixed);
    if (group && Object.hasOwn(group, property)) group[property] = value;
  }
  return { get: () => fixed, subscribe() {} };
}

const workspaceControls = controls;
const shape = workspaceControls('Pill shape', {
  cornerRadius: [light ? 19 : 18, 0, 19, 1],
  selectionCornerRadius: [light ? 16 : 14, 0, 16, 1],
  cornerSmoothing: [60, 0, 100, 1],
});
function applyPillShape() {
  const { cornerRadius, selectionCornerRadius, cornerSmoothing } = shape.get();
  canvasStyle.setProperty('--pill-corner-radius', cornerRadius + 'px');
  canvasStyle.setProperty('--pill-selection-radius', selectionCornerRadius + 'px');
  canvasStyle.setProperty('--pill-corner-smoothing', cornerSmoothing / 100);
}
shape.subscribe(applyPillShape);
applyPillShape();

const motion = workspaceControls('Pill motion', { slideDuration: [260, 80, 600, 10] });
function applyPillMotion() {
  canvasStyle.setProperty('--pill-slide-duration', motion.get().slideDuration + 'ms');
}
motion.subscribe(applyPillMotion);
applyPillMotion();

const pillSchema = {
  tint: {
    color: light ? '#f9fafd' : '#18181a',
    opacity: [light ? 86 : 75, 0, 100, 1],
  },
  backdrop: {
    blur: [12, 0, 32, 1],
    saturation: [115, 0, 200, 1],
  },
  topShine: {
    color: '#ffffff',
    opacity: [6, 0, 25, 1],
    fadeDepth: [44, 10, 100, 1],
  },
  border: {
    matchComposer: light,
    color: light ? '#1f2536' : '#9a9a9f',
    opacity: [light ? 11 : 34, 0, 100, 1],
    width: [1, 0, 4, 0.25],
  },
  shadow: {
    color: '#000000',
    opacity: [light ? 14 : 22, 0, 100, 1],
    blur: [light ? 22 : 13, 0, 48, 1],
    horizontalOffset: [0, -20, 20, 1],
    verticalOffset: [6, -20, 20, 1],
    spread: [light ? 0 : 1, -12, 20, 1],
  },
};
const fixedPill = defaults(pillSchema);
const pill = workspaceControls('Pill material', light ? pillSchema : { shadow: pillSchema.shadow });
function applyPillMaterial() {
  const { tint, backdrop, topShine, border, shadow } = { ...fixedPill, ...pill.get() };
  canvas.toggleAttribute('data-custom-pill-border', !border.matchComposer);
  const values = {
    '--pill-tint': tint.color,
    '--pill-tint-opacity': tint.opacity + '%',
    '--pill-backdrop-blur': backdrop.blur + 'px',
    '--pill-backdrop-saturation': backdrop.saturation + '%',
    '--pill-shine-color': topShine.color,
    '--pill-shine-opacity': topShine.opacity + '%',
    '--pill-shine-depth': topShine.fadeDepth + '%',
    '--pill-border-color': border.color,
    '--pill-border-opacity': border.opacity + '%',
    '--pill-border-width': border.width + 'px',
    '--pill-shadow-color': shadow.color,
    '--pill-shadow-opacity': shadow.opacity + '%',
    '--pill-shadow-blur': shadow.blur + 'px',
    '--pill-shadow-x': shadow.horizontalOffset + 'px',
    '--pill-shadow-y': shadow.verticalOffset + 'px',
    '--pill-shadow-spread': shadow.spread + 'px',
  };
  for (const [name, value] of Object.entries(values)) canvasStyle.setProperty(name, value);
}
pill.subscribe(applyPillMaterial);
applyPillMaterial();

const sendColors = workspaceControls('Disabled Send colors', light
  ? { background: '#f1f1f2', arrow: '#828289' }
  : { background: '#323232', arrow: '#5d5d5d' });
function applySendColors() {
  const { background, arrow } = sendColors.get();
  root.setProperty('--disabled-send-background', background);
  root.setProperty('--disabled-send-arrow', arrow);
}
sendColors.subscribe(applySendColors);
applySendColors();


const layout = workspaceControls('Attachment layout', {
  traySidePadding: [0, 0, 40, 1],
  horizontalPadding: [10, 4, 24, 1],
  topPadding: [10, 0, 24, 1],
  previewHover: {
    type: 'select',
    options: ['Off', 'Image 19', 'Image 20', 'Image 21', 'Image 22', 'Image 23'],
    default: 'Off',
  },
});

const corners = workspaceControls('Image corners', {
  cornerRadius: [14, 0, 33, 1],
  cornerSmoothing: [0, 0, 100, 1],
});

const textPadding = workspaceControls('Text padding', {
  horizontalPadding: [12, 0, 32, 1],
  topWithoutImages: [14, 0, 32, 1],
});

const buttonPadding = workspaceControls('Button padding', {
  horizontalPadding: [8, 0, 24, 1],
  bottomPadding: [8, 0, 24, 1],
  gapBetween: [6, 0, 24, 1],
  iconPadding: [5, 0, 9, 1],
});

const remove = workspaceControls('Delete button', {
  size: [20, 14, 32, 0.2],
  iconSize: [10, 8, 26, 1],
  strokeWidth: [1, 0.5, 3, 0.1],
  fillColor: light ? '#ededee' : '#e4e4e7',
  iconStrokeColor: light ? '#3b3c41' : '#1d1d1d',
  topOffset: [-6, -12, 20, 1],
  rightOffset: [-6, -12, 20, 1],
});

const icons = workspaceControls('Composer icons', {
  addWidth: [18, 8, 26, 1],
  addStrokeWidth: [1.3, 0.5, 3, 0.1],
  micWidth: [18, 8, 26, 1],
  micStrokeWidth: [1.3, 0.5, 3, 0.1],
  sendWidth: [16, 8, 26, 1],
  sendStrokeWidth: [1.5, 0.5, 3, 0.1],
});

const tagPadding = workspaceControls('Item tag padding', {
  horizontal: [8, 0, 24, 1],
  top: [4, 0, 20, 1],
  bottom: [5, 0, 20, 1],
});
function applyTagPadding() {
  const { horizontal, top, bottom } = tagPadding.get();
  applyPixels({
    '--attachment-tag-padding-horizontal': horizontal,
    '--attachment-tag-padding-top': top,
    '--attachment-tag-padding-bottom': bottom,
  });
}

const tags = workspaceControls('Image tags', {
  gapBelow: [18, 0, 64, 1],
  textSize: [12, 8, 16, 1],

  cornerRadius: [12, 0, 12, 1],
  fillColor: light ? '#f3f3f4' : '#1d1d1d',
  textColor: light ? '#1a1b1d' : '#e4e4e7',
  rimColor: light ? 'rgba(0, 0, 0, 0.10)' : 'rgba(255, 255, 255, 0.0725)',
  fillOpacity: [100, 40, 100, 1],
  backdropBlur: [0, 0, 24, 1],
  shadowStrength: [0, 0, 100, 1],
});

const style = document.documentElement.style;
const shelf = document.querySelector('#chat-attachments');
function applyPixels(values) {
  for (const [name, value] of Object.entries(values)) style.setProperty(name, value + 'px');
}
function applyLayout() {
  const { traySidePadding, horizontalPadding, topPadding, previewHover } = layout.get();
  applyPixels({
    '--attachment-tray-side-padding': traySidePadding,
    '--attachment-padding-horizontal': horizontalPadding,
    '--attachment-top-padding': topPadding,
    '--attachment-bottom-padding': 0,
  });
  for (const tile of shelf.querySelectorAll('[data-image-label]')) {
    tile.dataset.previewHover = String(tile.dataset.imageLabel === previewHover);
  }
  window.dispatchEvent(new Event('attachment-layout-change'));
}
function applyTextPadding() {
  const { horizontalPadding, topWithoutImages } = textPadding.get();
  applyPixels({
    '--composer-text-padding-horizontal': horizontalPadding,
    '--composer-text-top-without-images': topWithoutImages,
    '--composer-text-padding-bottom': 0,
  });
  window.dispatchEvent(new Event('composer-padding-change'));
}
function applyButtonPadding() {
  const { horizontalPadding, bottomPadding, gapBetween, iconPadding } = buttonPadding.get();
  applyPixels({
    '--composer-buttons-padding-horizontal': horizontalPadding,
    '--composer-buttons-padding-bottom': bottomPadding,
    '--composer-buttons-gap-between': gapBetween,
    '--composer-button-icon-padding': iconPadding,
  });
}
function applyRemove() {
  const { size, iconSize, strokeWidth, fillColor, iconStrokeColor, topOffset, rightOffset } = remove.get();
  applyPixels({
    '--attachment-remove-size': size,
    '--attachment-remove-icon-size': iconSize,
    '--attachment-remove-stroke': strokeWidth,
    '--attachment-remove-top': topOffset,
    '--attachment-remove-right': rightOffset,
  });
  style.setProperty('--attachment-remove-fill', fillColor);
  style.setProperty('--attachment-remove-ink', iconStrokeColor);
}
function applyIcons() {
  const { addWidth, addStrokeWidth, micWidth, micStrokeWidth, sendWidth, sendStrokeWidth } = icons.get();
  applyPixels({
    '--composer-add-width': addWidth,
    '--composer-add-stroke': addStrokeWidth,
    '--composer-mic-width': micWidth,
    '--composer-mic-stroke': micStrokeWidth,
    '--composer-send-width': sendWidth,
    '--composer-send-stroke': sendStrokeWidth,
  });
}
function applyTags() {
  const { gapBelow, textSize, cornerRadius,
    fillColor, textColor, rimColor, fillOpacity, backdropBlur, shadowStrength } = tags.get();
  applyPixels({
    '--attachment-tag-gap': gapBelow,
    '--attachment-tag-font-size': textSize,
    '--attachment-tag-radius': cornerRadius,
    '--attachment-tag-blur': backdropBlur,
  });
  style.setProperty('--attachment-tag-fill', fillColor);
  style.setProperty('--attachment-tag-ink', textColor);
  style.setProperty('--attachment-tag-rim', rimColor);
  style.setProperty('--attachment-tag-opacity', fillOpacity + '%');
  style.setProperty('--attachment-tag-shadow', shadowStrength / 100);
}
function applyCorners() {
  const { cornerRadius, cornerSmoothing } = corners.get();
  style.setProperty('--attachment-radius', cornerRadius + 'px');
  style.setProperty('--attachment-smoothing', cornerSmoothing / 100);
}
layout.subscribe(applyLayout);
textPadding.subscribe(applyTextPadding);
buttonPadding.subscribe(applyButtonPadding);
remove.subscribe(applyRemove);
icons.subscribe(applyIcons);
tagPadding.subscribe(applyTagPadding);
applyTagPadding();
tags.subscribe(applyTags);
corners.subscribe(applyCorners);
applyLayout();
applyTextPadding();
applyButtonPadding();
applyRemove();
applyIcons();
applyTags();
applyCorners();
const imagePreview = workspaceControls('Image preview', {
  backdropBlur: [light ? 6 : 12, 0, 32, 1],
  overlayOpacity: [light ? 50 : 60, 0, 90, 1],
  zoomDuration: [400, 100, 800, 10],
  edgePadding: [16, 0, 48, 1],
});
function applyImagePreview() {
  const { backdropBlur, overlayOpacity, zoomDuration, edgePadding } = imagePreview.get();
  applyPixels({ '--preview-blur': backdropBlur });
  style.setProperty('--image-preview-overlay', overlayOpacity / 100);
  style.setProperty('--image-preview-duration', zoomDuration + 'ms');
  style.setProperty('--image-preview-padding', edgePadding + 'px');
  window.dispatchEvent(new Event('image-preview-settings-change'));
}
imagePreview.subscribe(applyImagePreview);
applyImagePreview();

const markerTint = workspaceControls('Marker tint', {
  adjacentTint: [66, 0, 100, 1],
  outerTint: [33, 0, 100, 1],
  connectorOpacity: [0, 0, 70, 1],
});
function applyMarkerTint() {
  window.dispatchEvent(new CustomEvent('voice-demo-to-composer', {
    detail: { type: 'study-wave-marker-tint', ...markerTint.get() },
  }));
}
markerTint.subscribe(applyMarkerTint);
applyMarkerTint();

const scrollCue = workspaceControls('Expanded scroll cue', {
  arrowSize: [light ? 28 : 32, 22, 40, 1],
  gradientHeight: [light ? 56 : 72, 12, 100, 1],
  scrollDuration: [light ? 400 : 300, 120, 800, 10],
});
function applyScrollCue() {
  const { arrowSize, gradientHeight, scrollDuration } = scrollCue.get();
  root.setProperty('--draft-arrow-size', arrowSize + 'px');
  root.setProperty('--draft-fade-height', gradientHeight + 'px');
  root.setProperty('--draft-scroll-duration', scrollDuration + 'ms');
}
scrollCue.subscribe(applyScrollCue);
applyScrollCue();

if (light) {
  const documentAttachment = controls('Document attachment', { iconColor: '#b0b0b0' });
  const applyIconColor = () => root.setProperty('--document-icon-color', documentAttachment.get().iconColor);
  documentAttachment.subscribe(applyIconColor);
  applyIconColor();
}


const inlineReferences = workspaceControls('Inline references', {
  referenceText: light ? '#6624bf' : '#a16eff',
  selectionHighlight: light ? 'rgba(255, 141, 41, 0.35)' : '#a16eff5c',
});
function applyInlineReferenceColors() {
  const { referenceText, selectionHighlight } = inlineReferences.get();
  root.setProperty('--inline-reference-color', referenceText);
  root.setProperty('--inline-selection-color', selectionHighlight);
}
inlineReferences.subscribe(applyInlineReferenceColors);
applyInlineReferenceColors();

const textPreview = controls('Text preview', {
  panel: {
    fill: light ? '#fafafdd6' : '#46464aad',
    blur: [12, 0, 40, 1],
    text: light ? '#1a1b1d' : '#ffffff',
    textSize: [16, 12, 32, 1],
  },
  backdrop: {
    tint: light ? '#00000080' : '#00000099',
    blur: [light ? 6 : 12, 0, 40, 1],
  },
  scrollThumb: {
    fill: light ? '#e7e7e980' : '#30303080',
    hover: light ? '#b9b9bfaa' : '#303030dd',
    width: [6, 3, 14, 1],
    rightPadding: [4, 0, 20, 1],
    endPadding: [6, 0, 28, 1],
  },
  closeButton: {
    fill: light ? '#f1f1f2' : '#141414d1',
    hover: light ? '#e7e7e9' : '#303030',
    icon: light ? '#1a1b1d' : '#ffffff',
    size: [44, 28, 64, 1],
    gap: [16, 4, 36, 1],
  },
});
function applyTextPreview() {
  const { panel, backdrop, scrollThumb, closeButton } = textPreview.get();
  applyPixels({
    '--text-preview-panel-blur': panel.blur,
    '--text-preview-font-size': panel.textSize,
    '--text-preview-backdrop-blur': backdrop.blur,
    '--text-preview-thumb-width': scrollThumb.width,
    '--text-preview-scroll-right': scrollThumb.rightPadding,
    '--text-preview-scroll-ends': scrollThumb.endPadding,
    '--text-preview-close-size': closeButton.size,
    '--text-preview-close-gap': closeButton.gap,
  });
  const colors = {
    '--text-preview-panel-fill': panel.fill,
    '--text-preview-ink': panel.text,
    '--text-preview-backdrop-fill': backdrop.tint,
    '--text-preview-thumb-fill': scrollThumb.fill,
    '--text-preview-thumb-hover': scrollThumb.hover,
    '--text-preview-close-fill': closeButton.fill,
    '--text-preview-close-hover': closeButton.hover,
    '--text-preview-close-ink': closeButton.icon,
  };
  for (const [property, color] of Object.entries(colors)) root.setProperty(property, color);
  window.dispatchEvent(new Event('image-preview-settings-change'));
}
textPreview.subscribe(applyTextPreview);
applyTextPreview();

const attachmentSize = controls('Attachment size', {
  trayThumbnail: [80, 40, 140, 1],
  previewMaxWidth: [75, 35, 95, 1],
  previewMaxHeight: [75, 35, 95, 1],
  textPanelMaxWidth: [620, 280, 1000, 10],
});
function applyAttachmentSize() {
  const { trayThumbnail, previewMaxWidth, previewMaxHeight, textPanelMaxWidth } = attachmentSize.get();
  applyPixels({
    '--attachment-thumbnail-size': trayThumbnail,
    '--text-preview-panel-max-width': textPanelMaxWidth,
  });
  root.setProperty('--attachment-preview-max-width', previewMaxWidth + '%');
  root.setProperty('--attachment-preview-max-height', previewMaxHeight + '%');
  window.dispatchEvent(new Event('attachment-layout-change'));
  window.dispatchEvent(new Event('image-preview-settings-change'));
}
attachmentSize.subscribe(applyAttachmentSize);
applyAttachmentSize();

}

applyDesign();
addEventListener('smart-dictation-theme', applyDesign);
