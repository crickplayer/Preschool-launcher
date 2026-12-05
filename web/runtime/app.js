// App shell: home screen, activity router, session timer and bedtime.

import { bridge } from './bridge.js';
import { store, today } from './store.js';
import { loadVoice, say, stop, wait } from './speech.js';
import { createMascot, miniMascot } from './mascot.js';
import { engine, suggestArea, logMinutes } from './engine.js';
import { el } from './ui.js';
import { openParentGate, openParentArea } from './parent.js';

const LANG = 'en-US';

/** The six doors. `module` is loaded on demand from activities/. */
export const AREAS = [
  { id: 'read',   name: 'Read',   icon: '\u{1F4D6}', color: 'var(--read)',   module: 'read-blend.js',     content: 'read.json',  hello: 'Let’s read words!' },
  { id: 'write',  name: 'Write',  icon: '✏️', color: 'var(--write)', module: 'write-trace.js',   content: 'write.json', hello: 'Let’s draw letters!' },
  { id: 'math',   name: 'Math',   icon: '\u{1F522}', color: 'var(--math)',   module: 'math-numbers.js',   content: 'math.json',  hello: 'Let’s play with numbers!' },
  { id: 'think',  name: 'Think',  icon: '\u{1F9E9}', color: 'var(--think)',  module: 'think-patterns.js', content: 'think.json', hello: 'Let’s solve puzzles!' },
  { id: 'build',  name: 'Build',  icon: '\u{1F9F1}', color: 'var(--build)',  module: 'build-board.js',    content: 'build.json', hello: 'Let’s build something!' },
  { id: 'create', name: 'Create', icon: '\u{1F3A8}', color: 'var(--create)', module: 'create-draw.js',    content: null,         hello: 'Let’s make a picture!' },
];

const app = document.getElementById('app');
let mode = 'home';           // 'home' | 'activity' | 'parent' | 'sleep'
let currentArea = null;
let activityAbort = null;
let lastTick = Date.now();
let warned = false;

function applySettings() {
  document.body.classList.toggle('left-handed', store.settings.handed === 'left');
  bridge.setVolumeCap(store.settings.volumeCap);
  bridge.setBrightnessCap(store.settings.brightnessCap);
}

// ---------------------------------------------------------------- home

export function showHome({ greet = true } = {}) {
  endActivity();
  mode = 'home';
  const mascot = createMascot();
  const bubble = el('div', { class: 'bubble' });
  const suggested = suggestArea();
  const disabled = new Set(store.settings.disabledAreas);

  const doors = el('div', { class: 'doors' });
  for (const a of AREAS) {
    if (disabled.has(a.id)) continue;
    const door = el('button', {
      class: `door${a.id === suggested ? ' suggested' : ''}`,
      style: { background: a.color },
      'aria-label': a.name,
      onclick: () => openArea(a),
    }, a.icon, el('span', { class: 'label' }, a.name));
    doors.append(door);
  }

  const corner = el('button', { class: 'parent-corner', 'aria-label': 'Grown-ups' }, '⚙️', el('i', { class: 'hold-ring' }));
  holdToOpen(corner, 3000, () => openParentGate({ onPass: () => showParent() }));

  const screen = el('div', { class: 'screen home' }, doors, mascot.el, bubble, corner);
  mascot.el.addEventListener('click', () => { mascot.hop(); say('Hi! I’m Pip. Tap a circle to play!'); });
  app.replaceChildren(screen);

  bridge.reportHealthy();

  if (greet) {
    const name = store.settings.childName;
    const s = AREAS.find((a) => a.id === suggested);
    setTimeout(() => {
      mascot.hop();
      say(`${name ? `Hi ${name}! ` : 'Hi! '}How about ${s ? s.name.toLowerCase() : 'a game'}?`);
    }, 400);
  }
}

/** Long-press helper: the parent gate needs a 3-second hold, which small children rarely do by accident. */
function holdToOpen(btn, ms, onDone) {
  let timer = 0;
  const ring = btn.querySelector('.hold-ring');
  const start = (e) => {
    e.preventDefault();
    if (ring) { ring.style.transition = `opacity ${ms}ms linear`; ring.style.opacity = '1'; }
    timer = setTimeout(() => { cancel(); onDone(); }, ms);
  };
  const cancel = () => {
    clearTimeout(timer);
    if (ring) { ring.style.transition = 'none'; ring.style.opacity = '0'; }
  };
  btn.addEventListener('pointerdown', start);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => btn.addEventListener(t, cancel));
  btn.addEventListener('click', (e) => e.preventDefault());
}

// ---------------------------------------------------------------- activities

const contentCache = {};
async function loadContent(file) {
  if (!file) return null;
  if (!contentCache[file]) {
    const res = await fetch(`content/${LANG}/${file}`);
    contentCache[file] = await res.json();
  }
  return contentCache[file];
}

async function openArea(area) {
  endActivity();
  mode = 'activity';
  currentArea = area;
  activityAbort = new AbortController();
  const signal = activityAbort.signal;
  const started = Date.now();
  signal.addEventListener('abort', () => logMinutes(area.id, (Date.now() - started) / 60000));

  const stage = el('div', { class: 'stage' });
  const helpers = { repeat: () => {} };
  const rail = el('div', { class: 'rail' },
    el('button', { 'aria-label': 'Home', onclick: () => { stop(); showHome({ greet: false }); } }, '\u{1F3E0}'),
    miniMascot(() => helpers.repeat()),
  );
  const screen = el('div', { class: 'screen', style: { background: `color-mix(in srgb, ${area.color} 14%, var(--bg))` } }, rail, stage);
  app.replaceChildren(screen);

  try {
    const [mod, content] = await Promise.all([
      import(`../activities/${area.module}`),
      loadContent(area.content),
    ]);
    if (signal.aborted) return;
    await say(area.hello);
    const ctx = {
      stage, rail, screen, content, engine, signal, settings: store.settings,
      /** Set what the mini mascot repeats when tapped. */
      setRepeat(fn) { helpers.repeat = fn; },
      alive() { return !signal.aborted; },
    };
    await mod.default(ctx);
    if (!signal.aborted) {
      await say('That was fun! Pick another game.');
      showHome({ greet: false });
    }
  } catch (e) {
    // Crash recovery: never show an error to the child.
    console.error('activity crashed', e);
    if (!signal.aborted) {
      await say('Oops! Pip got mixed up. Let’s go home.');
      showHome({ greet: false });
    }
  }
}

function endActivity() {
  if (activityAbort) { activityAbort.abort(); activityAbort = null; }
  currentArea = null;
}

// ---------------------------------------------------------------- parent

function showParent() {
  endActivity();
  stop();
  mode = 'parent';
  openParentArea(app, {
    onClose: () => { applySettings(); showHome({ greet: false }); },
    areas: AREAS,
    resetTodayTime,
  });
}

// ---------------------------------------------------------------- session timer and bedtime

function inBedtime() {
  const { bedtimeStart, bedtimeEnd } = store.settings;
  if (!bedtimeStart || !bedtimeEnd) return false;
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const a = toMin(bedtimeStart), b = toMin(bedtimeEnd);
  return a <= b ? mins >= a && mins < b : mins >= a || mins < b;
}

function showSleep(reason) {
  endActivity();
  mode = 'sleep';
  const corner = el('button', { class: 'parent-corner', 'aria-label': 'Grown-ups', style: { opacity: '0.25' } }, '⚙️', el('i', { class: 'hold-ring' }));
  holdToOpen(corner, 3000, () => openParentGate({ onPass: () => showParent(), onCancel: () => showSleep(reason) }));
  const msg = reason === 'bedtime'
    ? 'Pip is sleeping. See you in the morning!'
    : 'Playtime is done for today. Time to play with real toys!';
  app.replaceChildren(el('div', { class: 'screen sleep' },
    el('div', { class: 'moon' }, reason === 'bedtime' ? '\u{1F319}' : '\u{1F989}'),
    el('p', {}, msg),
    corner,
  ));
  say(reason === 'bedtime' ? 'Goodnight! Pip is going to sleep now.' : 'Great playing today! Now it’s time for a break. Can you count the stairs on your way?');
}

function tick() {
  const now = Date.now();
  const s = store.state.session;
  if (s.day !== today()) { s.day = today(); s.usedMs = 0; warned = false; }
  if (mode === 'home' || mode === 'activity') {
    s.usedMs += Math.min(now - lastTick, 5000);
    store.save();
  }
  lastTick = now;
  if (mode === 'parent' || mode === 'sleep') return;

  if (inBedtime()) { stop(); showSleep('bedtime'); return; }
  const limit = store.settings.sessionMinutes * 60000;
  if (limit > 0 && s.usedMs >= limit) {
    // Let the current activity end on a natural note: wait for the voice to finish.
    stop();
    showSleep('limit');
    return;
  }
  if (limit > 0 && !warned && limit - s.usedMs <= 2 * 60000) {
    warned = true;
    say('Two more minutes, then Pip needs a rest.');
  }
}

/** Parent reset of today's time (from the parent area). */
export function resetTodayTime() { store.state.session.usedMs = 0; store.save(); warned = false; }

// ---------------------------------------------------------------- start

async function start() {
  applySettings();
  await loadVoice(LANG);
  // Autoplay rules in browsers need a first tap before sound plays.
  if (!bridge.isNative) {
    app.replaceChildren(el('div', { class: 'screen sleep', style: { background: 'var(--bg)', color: 'var(--ink)' } },
      el('button', { class: 'door', style: { background: 'var(--think)', fontSize: '12vmin' }, onclick: () => go() }, '▶️'),
      el('p', {}, 'Tap to start')));
  } else {
    go();
  }
  setInterval(tick, 5000);
}

function go() {
  if (inBedtime()) showSleep('bedtime');
  else if (store.settings.sessionMinutes > 0 && store.state.session.day === today()
    && store.state.session.usedMs >= store.settings.sessionMinutes * 60000) showSleep('limit');
  else showHome();
}

// Block the context menu and accidental zoom gestures.
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

start();

export { wait };
