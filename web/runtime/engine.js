// Learning engine shared by every activity.
//
// Each activity works on one or more skills (e.g. "read.blend", "math.subitize").
// A skill has a level. The engine moves the child up after consistent success,
// steps back gently after repeated struggle, and mixes in short reviews of
// earlier levels (spaced practice). Activities ask the engine which level to
// show next and report each attempt back.

import { store, today } from './store.js';

const UP_AFTER = 4;        // correct first tries in a row to level up
const DOWN_AFTER = 3;      // struggles in a row to step back
const REVIEW_CHANCE = 0.2; // share of items drawn from an earlier level

function skill(id) {
  const s = store.state.skills;
  if (!s[id]) s[id] = { level: 1, streak: 0, misses: 0, seen: 0, mastered: 0, lastSeen: '' };
  return s[id];
}

export const engine = {
  /** Current level of a skill (1-based). */
  level(id) { return skill(id).level; },

  /** Set a starting level (parent override). */
  setLevel(id, level) { const s = skill(id); s.level = Math.max(1, level); s.streak = 0; s.misses = 0; store.save(); },

  /**
   * Level to use for the next item: usually the current level, sometimes an
   * earlier one for review.
   */
  pickLevel(id) {
    const s = skill(id);
    if (s.level > 1 && Math.random() < REVIEW_CHANCE) {
      return 1 + Math.floor(Math.random() * (s.level - 1));
    }
    return s.level;
  },

  /**
   * Record one item. `firstTry` is true when the child got it without a hint
   * or a wrong attempt. Returns 'up', 'down' or null when the level changed.
   */
  record(id, { firstTry, level, maxLevel = 99 }) {
    const s = skill(id);
    s.seen += 1;
    s.lastSeen = today();
    let change = null;
    const isCurrent = level === undefined || level === s.level;
    if (firstTry) {
      s.misses = 0;
      if (isCurrent) s.streak += 1;
      if (s.streak >= UP_AFTER && s.level < maxLevel) {
        s.mastered = Math.max(s.mastered, s.level);
        s.level += 1; s.streak = 0; change = 'up';
      }
    } else {
      s.streak = 0;
      if (isCurrent) s.misses += 1;
      if (s.misses >= DOWN_AFTER && s.level > 1) { s.level -= 1; s.misses = 0; change = 'down'; }
    }
    logHistory(id.split('.')[0], firstTry);
    store.save();
    return change;
  },

  /** Summary for the parent skill map. */
  summary() {
    return Object.entries(store.state.skills).map(([id, s]) => ({ id, ...s }));
  },
};

function logHistory(area, correct) {
  const h = store.state.history;
  const day = today();
  let row = h.find((r) => r.day === day && r.area === area);
  if (!row) { row = { day, area, tries: 0, correct: 0, minutes: 0 }; h.push(row); }
  row.tries += 1;
  if (correct) row.correct += 1;
  // Keep 60 days.
  const cutoff = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  store.state.history = h.filter((r) => r.day >= cutoff);
}

/** Add active minutes to today's history row for an area. */
export function logMinutes(area, minutes) {
  const day = today();
  let row = store.state.history.find((r) => r.day === day && r.area === area);
  if (!row) { row = { day, area, tries: 0, correct: 0, minutes: 0 }; store.state.history.push(row); }
  row.minutes += minutes;
  store.save();
}

/**
 * Suggested next area for a balanced session: Read and Math every session,
 * then Write (3 days a week) or Think / Build (2 days each), then Create.
 */
export function suggestArea() {
  const day = today();
  const doneToday = new Set(store.state.history.filter((r) => r.day === day && r.minutes >= 2).map((r) => r.area));
  const dow = new Date().getDay(); // 0 = Sunday
  const rotating = [1, 3, 5].includes(dow) ? 'write' : [2, 4].includes(dow) ? 'think' : 'build';
  const order = ['read', 'math', rotating, 'create'];
  const disabled = new Set(store.settings.disabledAreas);
  return order.find((a) => !doneToday.has(a) && !disabled.has(a)) || 'create';
}

/** Shuffle a copy of an array. */
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
