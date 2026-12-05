# Kids Learning Launcher

A locked-down learning launcher for a Samsung Galaxy Tab S9 FE, built for a
4-year-old who knows letter sounds and capital letters and counts to 25.

It has two parts that live side by side in this repository:

| Folder | What it is | How it changes |
| --- | --- | --- |
| `web/` | The whole child experience: home screen, six learning areas, parent area. Plain HTML, CSS and JavaScript, no build step. | Edit, then release a **content pack**. Tablets pick it up over the air. |
| `android/` | A thin Kotlin app (the "shell"): full-screen WebView, kiosk lock, updates, speech, printing. | Rarely. When it does change, it also updates over the air. |
| `tools/` | Node scripts: check content, build packs, sign and publish releases, make voice clips. | |

## The six areas (MVP)

- **Read**: big/little letter matching, then tap-each-sound blending of
  decodable words (s a t p i n first), then short sentences with tricky words.
- **Write**: tracing capitals, shapes and lowercase starters with the correct
  start point, stroke order and direction. Watch, then solid, then dotted, then
  free. Printable worksheets for paper practice.
- **Math**: counting, quick looks (subitizing), ten-frames, more or less,
  number bonds on a bus, and adding by counting on.
- **Think**: patterns (AB, AAB, ABB, ABC) and sorting with a rule switch.
- **Build**: put blocks on outlines, fill shapes, copy a picture; turn blocks
  by tapping; count how tall. No physics yet.
- **Create**: free drawing with stamps, saved to a gallery.

Each skill levels up after 4 first-try successes in a row and steps back
after 3 struggles. Pip the owl suggests a door each day. Sessions have a daily
time limit and a bedtime; the parent area (hold the corner for 3 seconds, then
a PIN) shows progress and holds all settings.

## Try it on a computer

```bash
cd web && python3 -m http.server 8000
```

Then open http://localhost:8000. Any modern browser works; speech uses the
browser's voice until recorded clips are added.

## Change content and ship it

1. Edit files in `web/` (words are in `web/content/en-US/*.json`).
2. Check it: `node tools/validate.mjs` (for example, it stops a word from using
   a letter that has not been taught yet).
3. Bump `"version"` in `web/pack.json`.
4. Try it on the test tablet first, then release to everyone:

```bash
node tools/release.mjs --channel test --publish
```

```bash
node tools/release.mjs --channel stable --publish
```

Tablets install new packs between 1 and 5 am while charging, or right away
when you tap **Check for updates now** in the parent area. A new pack that
fails to show its home screen is rolled back automatically.

Setup of the tablet, the signing key and app releases is in
[docs/SETUP.md](docs/SETUP.md).

## What is not done yet

- Voice clips: `tools/voice/generate.mjs` makes them with the free Kokoro voice,
  but it has not been run yet, so the app currently uses the device voice. The
  phonics sounds (/s/, /a/...) need to be recorded by a person and checked by ear.
- Pictures are emoji placeholders.
- The Android app has been compiled but not yet tried on a real tablet.
