// Local storage for settings and progress. Everything stays on the device.
// Data lives in localStorage, which the Android WebView keeps in the app's
// private storage. Parents can export or erase it from the parent area.

const KEY = 'kidslauncher.v1';

const DEFAULTS = {
  settings: {
    childName: '',            // used for name tracing; optional
    handed: 'right',          // 'right' | 'left'
    sessionMinutes: 20,
    bedtimeStart: '19:30',    // device sleeps from here...
    bedtimeEnd: '07:00',      // ...until here
    volumeCap: 70,
    brightnessCap: 80,
    updateMode: 'auto',       // 'auto' | 'ask' | 'off'
    pinHash: '',              // SHA-256 of the parent PIN; empty = not set yet
    disabledAreas: [],        // e.g. ['build']
    speechRate: 0.9,
  },
  skills: {},                 // skillId -> { level, streak, misses, seen, mastered, lastSeen }
  history: [],                // { day, area, minutes, correct, tries } kept for 60 days
  gallery: [],                // saved drawings and builds as data URLs (capped)
  session: { day: '', usedMs: 0 },
};

function clone(v) { return JSON.parse(JSON.stringify(v)); }

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return clone(DEFAULTS);
    const data = JSON.parse(raw);
    // Merge so new settings added in later versions get their defaults.
    return {
      ...clone(DEFAULTS),
      ...data,
      settings: { ...DEFAULTS.settings, ...(data.settings || {}) },
      session: { ...DEFAULTS.session, ...(data.session || {}) },
    };
  } catch {
    return clone(DEFAULTS);
  }
}

let state = load();
let saveTimer = 0;

export const store = {
  get state() { return state; },
  get settings() { return state.settings; },

  save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); }
    }, 50);
  },

  setSetting(key, value) { state.settings[key] = value; this.save(); },

  exportJson() { return JSON.stringify(state, null, 2); },

  eraseAll() {
    state = clone(DEFAULTS);
    localStorage.removeItem(KEY);
  },
};

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
