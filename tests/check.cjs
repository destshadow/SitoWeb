const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

async function checkAscii(useVideoCallback) {
  const callbacks = new Map();
  let callbackId = 0, draws = 0;
  let play = () => Promise.resolve();
  const request = fn => { callbacks.set(++callbackId, fn); return callbackId; };
  const cancel = id => callbacks.delete(id);
  const video = {
    readyState: 2, videoWidth: 1920, videoHeight: 1080, currentTime: 0,
    play: () => play(), pause() {},
    ...(useVideoCallback ? { requestVideoFrameCallback: request, cancelVideoFrameCallback: cancel } : {})
  };
  const context = vm.createContext({
    assert, document: { hidden: false, addEventListener() {} }, requestAnimationFrame: request, cancelAnimationFrame: cancel,
    getComputedStyle: () => ({ fontFamily: 'monospace' }),
    testVideo: video,
    testContext: {
      measureText: () => ({ width: 7.2 }),
      drawImage() { draws++; },
      getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]) })
    }
  });
  vm.runInContext(read('sketch.js'), context);
  const run = code => vm.runInContext(code, context);
  run(`
    for (let sum = 0; sum <= 765; sum++) {
      assert.equal(CHARACTER_LOOKUP[sum], CHARS[Math.min(CHARS.length - 1, Math.floor(sum / 3 / 255 * CHARS.length))]);
    }
    video = testVideo; ctx = testContext;
    asciiMotion = { matches: false };
    asciiContainer = { clientWidth: 390, clientHeight: 844 };
    asciiLayers = Array.from({ length: 3 }, () => ({ style: {}, textContent: '' }));
    offscreen = { width: 2, height: 1 }; asciiRows = new Array(1);
    assert.equal(renderAscii(), true);
    assert(asciiLayers.every(layer => layer.textContent === ' @'));
    resizeAsciiGrid();
    assert.equal(offscreen.width, 43); assert.equal(offscreen.height, 57);
    asciiContainer.clientWidth = 3840; asciiContainer.clientHeight = 2160;
    resizeAsciiGrid();
    assert(offscreen.width <= 160 && offscreen.height <= 90);
    asciiContainer.clientWidth = 0;
    assert.equal(renderAscii(), false);
    asciiContainer.clientWidth = 390;
    offscreen.width = 2; offscreen.height = 1; asciiRows = new Array(1);
    asciiVisible = true; syncAsciiPlayback();
  `);
  await flush();
  assert.equal(callbacks.size, 1);
  function frame(now, time) {
    const [id, callback] = callbacks.entries().next().value;
    callbacks.delete(id);
    video.currentTime = time;
    callback(now, useVideoCallback ? { mediaTime: time } : undefined);
  }
  frame(100, 0);
  const first = draws;
  frame(110, 0.01); // Too early.
  frame(150, 0); // Same decoded frame.
  assert.equal(draws, first);
  frame(160, 0.06);
  assert.equal(draws, first + 1);
  run('document.hidden = true; syncAsciiPlayback(); assert.equal(asciiRunning, false);');
  assert.equal(callbacks.size, 0);
  run('document.hidden = false; syncAsciiPlayback();');
  await flush();
  assert.equal(callbacks.size, 1);
  run('asciiMotion.matches = true; syncAsciiPlayback(); assert.equal(asciiRunning, false);');
  assert.equal(callbacks.size, 0);
  // Failed autoplay is stopped, then retried on the next interaction.
  play = () => Promise.reject(new Error('Autoplay denied'));
  run('asciiMotion.matches = false; syncAsciiPlayback();');
  await flush();
  run('assert.equal(asciiRunning, false);');
  assert.equal(callbacks.size, 0);
  play = () => Promise.resolve();
  run('syncAsciiPlayback();');
  await flush();
  assert.equal(callbacks.size, 1);
  // A stale rejected request must not cancel a newer successful attempt.
  let rejectOld;
  play = () => new Promise((_, reject) => { rejectOld = reject; });
  run('stopAsciiPlayback(); syncAsciiPlayback(); stopAsciiPlayback();');
  play = () => Promise.resolve();
  run('syncAsciiPlayback();');
  await flush();
  rejectOld(new Error('Interrupted old request'));
  await flush();
  run('assert.equal(asciiRunning, true); asciiVisible = false; syncAsciiPlayback();');
  assert.equal(callbacks.size, 0);
}

function checkPagesAndScroll() {
  const pages = ['index.html', 'en.html'].map(read);
  const ids = html => [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids(pages[0]), ids(pages[1]));
  for (const [i, html] of pages.entries()) {
    assert(html.includes(`<html lang="${i ? 'en' : 'it'}">`));
    assert.equal(new Set(ids(html)).size, ids(html).length);
    assert.equal((html.match(/<section tabindex="0"/g) || []).length, 6);
    for (const [, ref] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      if (ref.startsWith('#')) assert(ids(html).includes(ref.slice(1)));
      else if (!ref.includes(':')) assert(fs.existsSync(path.join(root, ref)), ref);
    }
    assert(html.includes('mailto:marano@mofics.com'));
    // The owner's profiles and repositories are private: no external links on the site.
    assert(!/href="https?:/.test(html), 'external link found');
    for (const [, ref] of html.matchAll(/aria-labelledby="([^"]+)"/g)) assert(ids(html).includes(ref));
  }
  for (const [, ref] of read('css/style.css').matchAll(/url\("([^"]+)"\)/g)) {
    assert(fs.existsSync(path.resolve(root, 'css', ref)), ref);
  }
  const sections = Array.from({ length: 6 }, () => ({}));
  const handlers = {};
  let config, scrollTop, completed = false, cleanup;
  const track = { clientWidth: 1200, scrollLeft: 200,
    addEventListener(name, fn) { handlers[name] = fn; }, removeEventListener(name) { delete handlers[name]; } };
  const tweens = [];
  const trigger = { start: 0, end: 6000, getTween: snap => snap ? { kill() {} } : { progress(value) { completed = value === 1; } } };
  const gsap = {
    registerPlugin() {}, utils: { toArray: () => sections },
    matchMedia: () => ({ add: (_, fn) => { cleanup = fn(); } }),
    timeline(options) { config = options; return { scrollTrigger: trigger, to(target, params) { tweens.push(params); return this; } }; }
  };
  const ScrollTrigger = { update() {}, refresh() {} };
  const context = { gsap, ScrollTrigger,
    window: { gsap, ScrollTrigger, addEventListener: (_, fn) => fn(), scrollTo: value => { scrollTop = value.top; } },
    document: { addEventListener() {}, body: { classList: { add() {}, remove() {} } },
      querySelector: selector => selector === '.horizontal' ? track : { addEventListener() {} }, fonts: { ready: Promise.resolve() } }
  };
  vm.runInNewContext(read('gsap.js'), context);
  assert.equal(config.scrollTrigger.snap.snapTo, 0.2);
  assert.equal(config.scrollTrigger.end(), 'clamp(top+=6000 top)');
  track.clientWidth = 390;
  assert.equal(config.scrollTrigger.end(), 'clamp(top+=1950 top)');
  track.clientWidth = 1200;
  assert.equal(tweens[0].duration, 5);
  assert.equal(tweens[1].duration, 1);
  handlers.focusin({ target: { matches: () => false, closest: () => sections[4] } });
  assert.equal(scrollTop, undefined); // Tapping a panel must not force a snap.
  handlers.focusin({ target: { matches: () => true, closest: () => sections[5] } });
  assert.equal(scrollTop, 6000);
  assert.equal(track.scrollLeft, 0);
  assert(completed);
  cleanup();
  assert.equal(handlers.focusin, undefined);
}

(async () => {
  checkPagesAndScroll();
  await checkAscii(true);
  await checkAscii(false);
  console.log('PASS: bilingual pages, assets, six-panel scroll, keyboard focus, ASCII mapping, resize, video/RAF scheduling, reduced motion, autoplay rejection/retry and async races.');
})().catch(error => { console.error(error); process.exitCode = 1; });
