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
let asciiMotion;
let playbackAttempt = 0;

function setup() {
  noCanvas();
  noLoop(); // The video now drives updates instead of p5's continuous draw loop.
  asciiMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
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

  // Small/touch screens decode a lightweight copy; the ASCII rendering stays the same.
  const useLightVideo = window.matchMedia('(max-width: 768px), (pointer: coarse)').matches;
  video = createVideo(useLightVideo
    ? ['assets/test-mobile.mp4', 'assets/test.webm', 'assets/test.MOV']
    : ['assets/test.webm', 'assets/test.MOV']);
  video.hide();
  const media = video.elt;
  media.muted = true;
  media.playsInline = true;
  media.loop = true;
  media.playbackRate = 0.6;
  media.preload = 'metadata';
  media.addEventListener('loadeddata', syncAsciiPlayback);
  media.addEventListener('error', stopAsciiPlayback);

  new ResizeObserver(resizeAsciiGrid).observe(asciiContainer);
  new IntersectionObserver(([entry]) => {
    asciiVisible = entry.isIntersecting;
    syncAsciiPlayback();
  }).observe(asciiContainer);
  document.addEventListener('visibilitychange', syncAsciiPlayback);
  asciiMotion.addEventListener('change', syncAsciiPlayback);
  // Retry a denied autoplay only after a real user interaction.
  document.addEventListener('pointerdown', syncAsciiPlayback, { passive: true });
  document.addEventListener('keydown', syncAsciiPlayback);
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
  if (video && asciiMotion.matches && asciiVisible && !document.hidden) renderAscii();
}

function syncAsciiPlayback() {
  const visible = asciiVisible && !document.hidden;
  if (!visible || asciiMotion.matches || video.elt.error) {
    stopAsciiPlayback();
    if (visible && asciiMotion.matches) renderAscii();
    return;
  }
  if (asciiRunning) return;
  asciiRunning = true;
  lastAsciiFrame = -Infinity;
  lastMediaTime = -1;
  const attempt = ++playbackAttempt;
  video.elt.play().then(() => {
    if (attempt === playbackAttempt && asciiRunning) scheduleAsciiFrame();
  }).catch(() => {
    // Do not let an old rejected play() cancel a newer playback attempt.
    if (attempt === playbackAttempt) stopAsciiPlayback();
  });
}

function stopAsciiPlayback() {
  playbackAttempt++;
  asciiRunning = false;
  video.elt.pause();
  if (asciiCallback !== null) {
    if (video.elt.requestVideoFrameCallback) video.elt.cancelVideoFrameCallback(asciiCallback);
    else cancelAnimationFrame(asciiCallback);
    asciiCallback = null;
  }
}

function scheduleAsciiFrame() {
  if (!asciiRunning || asciiCallback !== null) return;
  asciiCallback = video.elt.requestVideoFrameCallback
    ? video.elt.requestVideoFrameCallback(updateAsciiFrame)
    : requestAnimationFrame(updateAsciiFrame);
}

function updateAsciiFrame(now, metadata) {
  asciiCallback = null;
  if (!asciiRunning) return;
  const mediaTime = metadata ? metadata.mediaTime : video.elt.currentTime;
  if (video.elt.readyState >= 2 && now - lastAsciiFrame >= 1000 / ASCII_FPS && mediaTime !== lastMediaTime) {
    if (renderAscii()) {
      lastAsciiFrame = now;
      lastMediaTime = mediaTime;
    }
  }
  scheduleAsciiFrame();
}

function renderAscii() {
  const media = video.elt;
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
