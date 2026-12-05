// Parent gate and parent area. Adult UI: plain text, normal sizes.

import { bridge } from './bridge.js';
import { store, sha256, today } from './store.js';
import { engine } from './engine.js';
import { SKILLS } from './skills.js';
import { el } from './ui.js';
import { openPrintables } from './printables.js';

const LOCKOUT_MS = 60_000;
let wrongCount = 0;
let lockedUntil = 0;

// ---------------------------------------------------------------- gate

/**
 * PIN gate. First use asks the parent to create a PIN (entered twice).
 * Three wrong PINs lock the gate for one minute.
 */
export function openParentGate({ onPass, onCancel }) {
  const overlay = el('div', { class: 'screen parent', style: { zIndex: 50 } });
  const app = document.getElementById('app');
  const prev = [...app.children];
  app.append(overlay);

  const close = () => { overlay.remove(); onCancel && onCancel(); };
  const creating = !store.settings.pinHash;
  let firstPin = '';
  let entry = '';

  const title = el('h1', { style: { textAlign: 'center' } });
  const note = el('p', { style: { textAlign: 'center', color: '#666', minHeight: '1.4em' } });
  const dots = el('div', { class: 'pin-dots' }, ...Array.from({ length: 4 }, () => el('i')));
  const pad = el('div', { class: 'pin-pad' });

  const setTitle = () => {
    if (Date.now() < lockedUntil) {
      title.textContent = 'Locked';
      note.textContent = `Too many tries. Wait ${Math.ceil((lockedUntil - Date.now()) / 1000)} seconds.`;
      return;
    }
    title.textContent = creating ? (firstPin ? 'Enter the new PIN again' : 'Create a 4-digit parent PIN') : 'Parent PIN';
  };
  const paint = () => dots.querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < entry.length));

  const submit = async () => {
    const pin = entry; entry = ''; paint();
    if (creating) {
      if (!firstPin) { firstPin = pin; note.textContent = ''; setTitle(); return; }
      if (pin !== firstPin) { firstPin = ''; note.textContent = 'The PINs did not match. Start again.'; setTitle(); return; }
      store.setSetting('pinHash', await sha256(`kl:${pin}`));
      overlay.remove(); prev.forEach((c) => c.remove()); onPass();
      return;
    }
    if ((await sha256(`kl:${pin}`)) === store.settings.pinHash) {
      wrongCount = 0;
      overlay.remove(); prev.forEach((c) => c.remove()); onPass();
    } else {
      wrongCount += 1;
      note.textContent = 'Wrong PIN.';
      if (wrongCount >= 3) { lockedUntil = Date.now() + LOCKOUT_MS; wrongCount = 0; }
      setTitle();
    }
  };

  for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Cancel', '0', '⌫']) {
    pad.append(el('button', {
      style: k === 'Cancel' ? { fontSize: '16px' } : undefined,
      onclick: () => {
        if (k === 'Cancel') return close();
        if (Date.now() < lockedUntil) { setTitle(); return; }
        if (k === '⌫') entry = entry.slice(0, -1);
        else if (entry.length < 4) entry += k;
        paint();
        if (entry.length === 4) submit();
      },
    }, k));
  }
  overlay.append(el('div', { class: 'wrap' }, title, note, dots, pad));
  setTitle();
  const t = setInterval(() => { if (!overlay.isConnected) clearInterval(t); else if (Date.now() < lockedUntil) setTitle(); }, 1000);
}

// ---------------------------------------------------------------- parent area

export function openParentArea(app, { onClose, areas, resetTodayTime }) {
  const s = store.settings;
  const wrap = el('div', { class: 'wrap' });
  const screen = el('div', { class: 'screen parent' }, wrap);
  app.replaceChildren(screen);

  const render = () => {
    wrap.replaceChildren(
      el('div', { class: 'row', style: { justifyContent: 'space-between' } },
        el('h1', {}, 'Parent area'),
        el('button', { class: 'primary', onclick: onClose }, 'Back to Pip')),
      todayCard(),
      skillCard(),
      settingsCard(),
      areasCard(),
      printCard(),
      updatesCard(),
      deviceCard(),
    );
  };

  // ---- today
  function todayCard() {
    const used = Math.round(store.state.session.day === today() ? store.state.session.usedMs / 60000 : 0);
    const rows = store.state.history.filter((r) => r.day >= new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10));
    const byArea = {};
    for (const r of rows) {
      byArea[r.area] ||= { minutes: 0, tries: 0, correct: 0 };
      byArea[r.area].minutes += r.minutes; byArea[r.area].tries += r.tries; byArea[r.area].correct += r.correct;
    }
    return el('div', { class: 'card' },
      el('h2', { style: { marginTop: 0 } }, 'Today'),
      el('p', {}, `Played ${used} of ${s.sessionMinutes} minutes today.`),
      el('button', { onclick: () => { resetTodayTime(); render(); } }, 'Give more time today (reset timer)'),
      el('h2', {}, 'Last 7 days'),
      el('table', {},
        el('tr', {}, el('th', {}, 'Area'), el('th', {}, 'Minutes'), el('th', {}, 'Items tried'), el('th', {}, 'First-try success')),
        ...areas.map((a) => {
          const b = byArea[a.id] || { minutes: 0, tries: 0, correct: 0 };
          return el('tr', {}, el('td', {}, a.name), el('td', {}, Math.round(b.minutes)), el('td', {}, b.tries),
            el('td', {}, b.tries ? `${Math.round((100 * b.correct) / b.tries)}%` : '–'));
        })),
    );
  }

  // ---- skill map
  function skillCard() {
    const table = el('table', {}, el('tr', {}, el('th', {}, 'Skill'), el('th', {}, 'Now working on'), el('th', {}, 'Progress'), el('th', {}, 'Set level')));
    for (const [id, def] of Object.entries(SKILLS)) {
      const level = engine.level(id);
      const sel = el('select', { onchange: (e) => { engine.setLevel(id, Number(e.target.value)); render(); } },
        ...def.levels.map((name, i) => el('option', { value: i + 1, selected: i + 1 === level }, `${i + 1}. ${name}`)));
      const pct = Math.round(((level - 1) / Math.max(1, def.levels.length - 1)) * 100);
      table.append(el('tr', {},
        el('td', {}, def.name),
        el('td', {}, def.levels[level - 1] || 'Done'),
        el('td', {}, el('span', { class: 'meter' }, el('i', { style: { width: `${pct}%` } }))),
        el('td', {}, sel)));
    }
    return el('div', { class: 'card' }, el('h2', { style: { marginTop: 0 } }, 'Skill map'),
      el('p', { style: { color: '#666' } }, 'Levels go up after 4 first-try successes in a row and step back after 3 struggles. You can set any starting level.'),
      table);
  }

  // ---- settings
  function field(label, input) { return el('div', { class: 'row' }, el('label', { style: { minWidth: '220px' } }, label), input); }
  function settingsCard() {
    return el('div', { class: 'card' }, el('h2', { style: { marginTop: 0 } }, 'Settings'),
      field('Child’s first name (for tracing)', el('input', { value: s.childName, maxlength: 12, onchange: (e) => store.setSetting('childName', e.target.value.trim().replace(/[^A-Za-z]/g, '').toUpperCase()) })),
      field('Writing hand', el('select', { onchange: (e) => store.setSetting('handed', e.target.value) },
        el('option', { value: 'right', selected: s.handed === 'right' }, 'Right'),
        el('option', { value: 'left', selected: s.handed === 'left' }, 'Left'))),
      field('Daily play time (minutes, 0 = no limit)', el('input', { type: 'number', min: 0, max: 120, value: s.sessionMinutes, onchange: (e) => store.setSetting('sessionMinutes', Number(e.target.value)) })),
      field('Bedtime starts', el('input', { type: 'time', value: s.bedtimeStart, onchange: (e) => store.setSetting('bedtimeStart', e.target.value) })),
      field('Bedtime ends', el('input', { type: 'time', value: s.bedtimeEnd, onchange: (e) => store.setSetting('bedtimeEnd', e.target.value) })),
      field('Volume limit (%)', el('input', { type: 'range', min: 10, max: 100, value: s.volumeCap, onchange: (e) => { store.setSetting('volumeCap', Number(e.target.value)); bridge.setVolumeCap(Number(e.target.value)); } })),
      field('Brightness limit (%)', el('input', { type: 'range', min: 20, max: 100, value: s.brightnessCap, onchange: (e) => { store.setSetting('brightnessCap', Number(e.target.value)); bridge.setBrightnessCap(Number(e.target.value)); } })),
      field('Voice speed', el('input', { type: 'range', min: 0.6, max: 1.2, step: 0.05, value: s.speechRate, onchange: (e) => store.setSetting('speechRate', Number(e.target.value)) })),
    );
  }

  // ---- areas on/off
  function areasCard() {
    return el('div', { class: 'card' }, el('h2', { style: { marginTop: 0 } }, 'Areas on the home screen'),
      ...areas.map((a) => el('div', { class: 'row' },
        el('input', {
          type: 'checkbox', id: `area-${a.id}`, checked: !s.disabledAreas.includes(a.id),
          onchange: (e) => {
            const set = new Set(s.disabledAreas);
            if (e.target.checked) set.delete(a.id); else set.add(a.id);
            store.setSetting('disabledAreas', [...set]);
          },
        }),
        el('label', { for: `area-${a.id}` }, `${a.icon} ${a.name}`))));
  }

  // ---- printables
  function printCard() {
    return el('div', { class: 'card' }, el('h2', { style: { marginTop: 0 } }, 'Printable worksheets'),
      el('p', {}, 'Tracing sheets that match what your child is practicing now. Practice on paper builds real pencil grip.'),
      el('button', { onclick: () => openPrintables(app, { level: engine.level('write.trace'), name: s.childName, onClose: render }) }, 'Open worksheet'));
  }

  // ---- updates
  function updatesCard() {
    const info = bridge.info();
    return el('div', { class: 'card' }, el('h2', { style: { marginTop: 0 } }, 'Updates'),
      el('p', {}, `App shell: ${info.shell} · Content pack: ${info.pack} · Channel: ${info.channel}`),
      info.lastUpdate ? el('p', { class: 'muted' }, `Last update check: ${info.lastUpdate}`) : null,
      field('Install updates', el('select', { onchange: (e) => { store.setSetting('updateMode', e.target.value); bridge.setUpdateMode(e.target.value); } },
        el('option', { value: 'auto', selected: s.updateMode === 'auto' }, 'Automatically at night, while charging'),
        el('option', { value: 'ask', selected: s.updateMode === 'ask' }, 'Only when I tap Check now'),
        el('option', { value: 'off', selected: s.updateMode === 'off' }, 'Off'))),
      el('div', { class: 'row' },
        el('button', { onclick: () => bridge.checkForUpdates() }, 'Check for updates now'),
        el('button', { onclick: () => { if (confirm('Go back to the previous content version?')) bridge.rollback(); } }, 'Roll back content')));
  }

  // ---- device and data
  function deviceCard() {
    return el('div', { class: 'card' }, el('h2', { style: { marginTop: 0 } }, 'Device and data'),
      el('div', { class: 'row' },
        el('button', { onclick: () => { bridge.exitKiosk(); } }, 'Unlock tablet for grown-up use'),
        bridge.isNative ? el('button', {
          onclick: () => {
            if (confirm('Remove kiosk control? Do this only before uninstalling the app. The tablet becomes a normal tablet.')) bridge.releaseDeviceOwner();
          },
        }, 'Remove kiosk control (before uninstalling)') : null,
        el('button', { onclick: () => { store.setSetting('pinHash', ''); alert('PIN cleared. You will create a new one next time.'); } }, 'Change PIN')),
      el('div', { class: 'row' },
        el('button', {
          onclick: () => {
            const blob = new Blob([store.exportJson()], { type: 'application/json' });
            const a = el('a', { href: URL.createObjectURL(blob), download: `pip-progress-${today()}.json` });
            document.body.append(a); a.click(); a.remove();
          },
        }, 'Export progress'),
        el('button', { onclick: () => { if (confirm('Erase all progress and settings on this tablet?')) { store.eraseAll(); location.reload(); } } }, 'Erase everything')),
      el('p', { style: { color: '#666' } }, 'Nothing leaves this tablet. No accounts, no ads, no tracking.'));
  }

  render();
}
