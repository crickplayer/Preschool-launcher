// Small DOM helpers and shared feedback used by all activities.

import { say } from './speech.js';
import { pick } from './engine.js';

/** Create an element: el('button', { class: 'x', onclick }, 'text', child) */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'html') node.innerHTML = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

const PRAISE = [
  'You did it!', 'Great work!', 'You kept trying!', 'Wonderful!', 'You figured it out!', 'Nice thinking!',
];
const NUDGE = ['Let’s try another one.', 'Hmm, look again.', 'Almost! Try again.', 'Good try! One more time.'];

export function praise() { return say(pick(PRAISE)); }
export function nudge() { return say(pick(NUDGE)); }

/** Falling stars and hearts. Purely visual, no score. */
export function celebrate(root, count = 18) {
  const layer = el('div', { class: 'celebrate' });
  const bits = ['⭐', '\u{1F496}', '\u{1F31F}', '\u{1F388}', '✨'];
  for (let i = 0; i < count; i++) {
    const s = el('span', {}, pick(bits));
    s.style.left = `${Math.random() * 100}%`;
    s.style.animationDelay = `${Math.random() * 0.5}s`;
    layer.append(s);
  }
  root.append(layer);
  setTimeout(() => layer.remove(), 2300);
}

/** Row of dots showing progress through a round (not a score). */
export function progressDots(total) {
  const wrap = el('div', { class: 'progress-dots' });
  const dots = Array.from({ length: total }, () => el('i'));
  wrap.append(...dots);
  return { el: wrap, set(n) { dots.forEach((d, i) => d.classList.toggle('on', i < n)); } };
}

/** Wait for one of several choice buttons to be tapped correctly. Wrong taps nudge. */
export function choiceRound({ container, choices, render, isRight, onWrong }) {
  return new Promise((resolve) => {
    let wrongs = 0;
    container.replaceChildren();
    for (const c of choices) {
      const b = el('button', { class: 'choice' });
      render(b, c);
      b.addEventListener('click', () => {
        if (b.disabled) return;
        if (isRight(c)) {
          b.classList.add('right');
          container.querySelectorAll('button').forEach((x) => { x.disabled = true; });
          resolve({ firstTry: wrongs === 0, wrongs });
        } else {
          wrongs += 1;
          b.classList.add('wrong');
          b.disabled = true;
          onWrong ? onWrong(c, wrongs) : nudge();
        }
      });
      container.append(b);
    }
  });
}
