const CHARS = " .,_-+=*IFOCMS%#@";
const ASCII_FPS = 24;
const ASCII_MAX_COLUMNS = 160;
const ASCII_MAX_ROWS = 90;
const CHARACTER_LOOKUP = Array.from({ length: 766 }, (_, sum) =>
  CHARS[Math.min(CHARS.length - 1, Math.floor(sum / 765 * CHARS.length))]
);

let video, offscreen, ctx;
let asciiContainer;
let asciiLayers = [];
let asciiVisible = false;
let asciiRunning = false;
let asciiCallback = null;
let lastAsciiFrame = -Infinity;
let lastMediaTime = -1;
let previousAscii = '';
let asciiRows = [];
let playbackAttempt = 0;

// Deferred scripts run before DOMContentLoaded, so this listener always fires.
document.addEventListener?.('DOMContentLoaded', setup);

function setup() {
  asciiContainer = document.getElementById('ascii-container');
  asciiLayers = ['big-ascii', 'big-ascii-ghost-red', 'big-ascii-ghost-blue'].map((id, i) => {
    const layer = document.createElement('div');
    layer.id = id;
    if (i) layer.className = 'glitch-layer';
    layer.setAttribute('aria-hidden', 'true');
    asciiContainer.appendChild(layer);
    return layer;
  });

  offscreen = document.createElement('canvas');
  ctx = offscreen.getContext('2d', { willReadFrequently: true });
  resizeAsciiGrid();

  // The bounded ASCII grid does not need the full-resolution video on desktop either.
  // A native hidden <video> only feeds the canvas: no drawing library is needed.
  video = document.createElement('video');
  video.defaultMuted = true;
  video.muted = true;
  video.playsInline = true;
  video.loop = true;
  video.preload = 'auto';
  video.hidden = true;
  video.setAttribute('aria-hidden', 'true');
  for (const [src, type] of [['assets/test-mobile.mp4', 'video/mp4'], ['assets/test.webm', 'video/webm']]) {
    const source = document.createElement('source');
    source.src = src;
    source.type = type;
    video.appendChild(source);
  }
  // defaultPlaybackRate survives source loading; playbackRate alone is reset.
  video.defaultPlaybackRate = video.playbackRate = 0.6;
  video.addEventListener('loadeddata', syncAsciiPlayback);
  // With <source> children, errors are reported on the last source, not the video.
  video.lastElementChild.addEventListener('error', stopAsciiPlayback);
  document.body.appendChild(video);

  new ResizeObserver(resizeAsciiGrid).observe(asciiContainer);
  new IntersectionObserver(([entry]) => {
    asciiVisible = entry.isIntersecting;
    syncAsciiPlayback();
  }).observe(asciiContainer);
  document.addEventListener('visibilitychange', syncAsciiPlayback);
  video.addEventListener('pause', () => {
    if (video.paused && asciiRunning) stopAsciiPlayback();
  });
  // Retry a denied autoplay only after a real user interaction.
  const retry = () => {
    if (!asciiRunning) syncAsciiPlayback();
  };
  document.addEventListener('pointerdown', retry, { passive: true });
  document.addEventListener('keydown', retry);
  window.addEventListener('pagehide', stopAsciiPlayback);
  window.addEventListener('pageshow', syncAsciiPlayback);
  document.dispatchEvent(new Event('ascii-ready'));
}

function resizeAsciiGrid() {
  // Measure the actual monospace glyph, including the CSS letter spacing.
  const style = getComputedStyle(asciiLayers[0]);
  const fontSize = 12;
  const lineHeight = 15;
  const letterSpacing = 2;
  ctx.font = `${fontSize}px ${style.fontFamily}`;
  const cellWidth = ctx.measureText('M').width + letterSpacing;
  const width = asciiContainer.clientWidth;
  const height = asciiContainer.clientHeight;
  // Enlarge cells only when needed to keep the pixel budget bounded.
  const scale = Math.max(1, width / (ASCII_MAX_COLUMNS * cellWidth), height / (ASCII_MAX_ROWS * lineHeight));
  for (const layer of asciiLayers) {
    layer.style.fontSize = `${fontSize * scale}px`;
    layer.style.lineHeight = `${lineHeight * scale}px`;
    layer.style.letterSpacing = `${letterSpacing * scale}px`;
  }
  offscreen.width = Math.max(1, Math.min(ASCII_MAX_COLUMNS, Math.ceil(width / (cellWidth * scale))));
  offscreen.height = Math.max(1, Math.min(ASCII_MAX_ROWS, Math.ceil(height / (lineHeight * scale))));
  asciiRows = new Array(offscreen.height);
  lastMediaTime = -1;
  previousAscii = '';
  // While stopped (e.g. autoplay denied), redraw the still frame at the new grid size.
  if (video && !asciiRunning && asciiVisible && !document.hidden) renderAscii();
}

function syncAsciiPlayback() {
  const visible = asciiVisible && !document.hidden;
  if (!visible || video.error) {
    stopAsciiPlayback();
    return;
  }
  if (asciiRunning) return;
  asciiRunning = true;
  lastAsciiFrame = -Infinity;
  lastMediaTime = -1;
  const attempt = ++playbackAttempt;
  video.play().then(() => {
    if (attempt === playbackAttempt && asciiRunning) scheduleAsciiFrame();
  }).catch(() => {
    // Do not let an old rejected play() cancel a newer playback attempt.
    if (attempt === playbackAttempt) {
      stopAsciiPlayback();
      renderAscii();
    }
  });
}

function stopAsciiPlayback() {
  playbackAttempt++;
  asciiRunning = false;
  video.pause();
  if (asciiCallback !== null) {
    cancelAnimationFrame(asciiCallback);
    asciiCallback = null;
  }
}

function scheduleAsciiFrame() {
  if (!asciiRunning || asciiCallback !== null) return;
  // A hidden video may advance without submitting frames to the compositor.
  // Refresh the visible text from the media clock, still capped at ASCII_FPS.
  asciiCallback = requestAnimationFrame(updateAsciiFrame);
}

function updateAsciiFrame(now) {
  asciiCallback = null;
  if (!asciiRunning) return;
  const mediaTime = video.currentTime;
  if (video.readyState >= 2 && now - lastAsciiFrame >= 1000 / ASCII_FPS && mediaTime !== lastMediaTime) {
    if (renderAscii()) {
      lastAsciiFrame = now;
      lastMediaTime = mediaTime;
    }
  }
  scheduleAsciiFrame();
}

function renderAscii() {
  const media = video;
  if (media.readyState < 2 || !media.videoWidth || !media.videoHeight ||
      !asciiContainer.clientWidth || !asciiContainer.clientHeight) return false;
  // Cover the section without stretching the source video on narrow screens.
  const ratio = asciiContainer.clientWidth / Math.max(1, asciiContainer.clientHeight);
  const sourceWidth = Math.min(media.videoWidth, media.videoHeight * ratio);
  const sourceHeight = Math.min(media.videoHeight, media.videoWidth / ratio);
  ctx.drawImage(media, (media.videoWidth - sourceWidth) / 2, (media.videoHeight - sourceHeight) / 2,
    sourceWidth, sourceHeight, 0, 0, offscreen.width, offscreen.height);
  const pixels = ctx.getImageData(0, 0, offscreen.width, offscreen.height).data;
  let pixelIndex = 0;
  for (let row = 0; row < offscreen.height; row++) {
    let text = '';
    for (let column = 0; column < offscreen.width; column++, pixelIndex += 4) {
      text += CHARACTER_LOOKUP[pixels[pixelIndex] + pixels[pixelIndex + 1] + pixels[pixelIndex + 2]];
    }
    asciiRows[row] = text;
  }
  const ascii = asciiRows.join('\n');
  if (ascii !== previousAscii) {
    for (const layer of asciiLayers) layer.textContent = ascii;
    previousAscii = ascii;
  }
  return true;
}
