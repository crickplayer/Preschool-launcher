// Pip the owl: the friendly guide who greets, narrates and gives hints.

import { setTalkHook } from './speech.js';

const SVG = `
<svg class="mascot" viewBox="0 0 200 220" role="img" aria-label="Pip the owl">
  <ellipse cx="100" cy="212" rx="60" ry="7" fill="rgba(0,0,0,0.12)"/>
  <path d="M40 120 Q40 40 100 40 Q160 40 160 120 Q160 205 100 205 Q40 205 40 120Z" fill="#8c6cf0"/>
  <path d="M62 135 Q100 112 138 135 Q138 195 100 197 Q62 195 62 135Z" fill="#e9e1ff"/>
  <path d="M48 62 L58 28 L78 50Z" fill="#7458d8"/>
  <path d="M152 62 L142 28 L122 50Z" fill="#7458d8"/>
  <circle cx="74" cy="92" r="27" fill="#fff"/>
  <circle cx="126" cy="92" r="27" fill="#fff"/>
  <g class="pupil"><circle cx="77" cy="95" r="12" fill="#2b2a33"/><circle cx="81" cy="90" r="4" fill="#fff"/></g>
  <g class="pupil"><circle cx="123" cy="95" r="12" fill="#2b2a33"/><circle cx="127" cy="90" r="4" fill="#fff"/></g>
  <path d="M88 118 L112 118 L100 128Z" fill="#ffb02e"/>
  <path class="beak-low" d="M92 127 L108 127 L100 136Z" fill="#f29a12"/>
  <path d="M40 125 Q22 150 44 172" stroke="#7458d8" stroke-width="12" fill="none" stroke-linecap="round"/>
  <path d="M160 125 Q178 150 156 172" stroke="#7458d8" stroke-width="12" fill="none" stroke-linecap="round"/>
  <path d="M82 203 l-6 10 M90 204 l0 11 M118 203 l6 10 M110 204 l0 11" stroke="#ffb02e" stroke-width="5" stroke-linecap="round"/>
</svg>`;

export function createMascot() {
  const wrap = document.createElement('div');
  wrap.className = 'mascot-wrap';
  wrap.innerHTML = SVG;
  const svg = wrap.querySelector('svg');
  setTalkHook((on) => svg.classList.toggle('talk', on));
  return {
    el: wrap,
    hop() { svg.classList.remove('hop'); void svg.getBoundingClientRect(); svg.classList.add('hop'); },
    look(dx, dy) {
      wrap.querySelectorAll('.pupil').forEach((p) => { p.style.transform = `translate(${dx * 5}px, ${dy * 5}px)`; });
    },
  };
}

/** A small Pip for activity screens: sits in the rail and repeats the instruction on tap. */
export function miniMascot(onTap) {
  const btn = document.createElement('button');
  btn.setAttribute('aria-label', 'Hear it again');
  btn.innerHTML = SVG;
  btn.style.padding = '0.6vmin';
  btn.addEventListener('click', onTap);
  setTalkHook((on) => btn.querySelector('svg').classList.toggle('talk', on));
  return btn;
}
