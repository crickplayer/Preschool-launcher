// Bridge to the native Android shell.
//
// On the tablet, the Kotlin shell injects `window.KidsShell` (see
// android/app/src/main/java/.../ShellBridge.kt). In a desktop browser there is
// no shell, so a mock is used: kiosk calls are logged and speech falls back to
// the browser's speechSynthesis.

const native = typeof window !== 'undefined' ? window.KidsShell : undefined;

function call(name, ...args) {
  if (native && typeof native[name] === 'function') {
    try { return native[name](...args); } catch (e) { console.warn('bridge', name, e); }
  }
  return undefined;
}

export const bridge = {
  /** True when running inside the Android shell. */
  isNative: !!native,

  /** Leave kiosk mode so a parent can use the tablet. Only called after the parent gate. */
  exitKiosk() { if (!native) console.info('[mock] exitKiosk'); return call('exitKiosk'); },
  enterKiosk() { if (!native) console.info('[mock] enterKiosk'); return call('enterKiosk'); },

  /** Speak with the device's text-to-speech. Used only when no recorded clip exists. */
  speak(text, rate) { return call('speak', String(text), Number(rate || 1)); },
  stopSpeaking() { return call('stopSpeaking'); },

  /** Report that the home screen rendered, so a freshly installed pack is kept (not rolled back). */
  reportHealthy() { return call('reportHealthy'); },

  /** Versions of the shell and the active pack, as JSON text. */
  info() {
    const raw = call('info');
    if (raw) { try { return JSON.parse(raw); } catch { /* fall through */ } }
    return { shell: 'browser-preview', pack: 'dev', channel: 'local', deviceOwner: false };
  },

  /** Ask the shell to check for updates now, outside the nightly window. */
  checkForUpdates() { if (!native) console.info('[mock] checkForUpdates'); return call('checkForUpdates'); },
  /** Return to the previous pack version. */
  rollback() { if (!native) console.info('[mock] rollback'); return call('rollback'); },
  /** Give up device-owner control so the app can be uninstalled. Only after the parent gate. */
  releaseDeviceOwner() { if (!native) console.info('[mock] releaseDeviceOwner'); return call('releaseDeviceOwner'); },
  /** Update mode: "auto" (nightly), "ask" (only on Check now) or "off". */
  setUpdateMode(mode) { return call('setUpdateMode', mode); },

  /** Cap the media volume (0-100). */
  setVolumeCap(pct) { return call('setVolumeCap', Number(pct)); },
  /** Cap screen brightness (0-100). */
  setBrightnessCap(pct) { return call('setBrightnessCap', Number(pct)); },
};
