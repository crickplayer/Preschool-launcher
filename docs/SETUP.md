# Setup

## 1. One-time: your update signing key

Updates are accepted only if they are signed with your private key. Make it on
your own computer (Node 20 or newer), never on a shared machine:

```bash
node tools/keygen.mjs
```

- `keys/update-signing.pem` is the private key. It is git-ignored. Back it up
  somewhere safe and offline (for example a USB stick and a password manager).
  If you lose it, the tablet cannot receive updates until you reinstall the app
  with a new key over USB.
- The script prints `UPDATE_PUBLIC_KEY=...`. Paste that line into
  `android/gradle.properties`.

## 2. Build the Android app

GitHub builds it for you (`.github/workflows/build-apk.yml`). You only make the
app signing key once and store it as an encrypted GitHub secret.

### Once: make the app signing key (Windows PowerShell)

1. Install Java, then close and reopen PowerShell:

```powershell
winget install Microsoft.OpenJDK.17
```

2. Make the key. It asks for a password (at least 6 characters; write it
   down) and some name questions (any answers are fine; type `yes` at the end):

```powershell
keytool -genkeypair -keystore $HOME\kids-release.jks -alias kids -keyalg RSA -keysize 4096 -validity 10000
```

3. Back up `kids-release.jks` and its password somewhere safe and offline.
   Android only installs app updates signed with this same file.

4. Copy the key file to the clipboard as text:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\kids-release.jks")) | Set-Clipboard
```

5. On GitHub open the repository, then **Settings > Secrets and variables >
   Actions > New repository secret**, and add two secrets:
   - Name `ANDROID_KEYSTORE_BASE64`, value: paste (Ctrl+V).
   - Name `ANDROID_KEYSTORE_PASSWORD`, value: the password from step 2.

### Each time: build

1. On GitHub open the **Actions** tab, pick **Build app (APK)**, then
   **Run workflow > Run workflow**. It takes about 5 minutes.
2. Open **Releases** (right side of the repository's main page). The newest
   "App ..." pre-release has `preschool-launcher-<version>.apk` to download.

These builds are marked pre-release, so tablets never install them by
themselves. Over-the-air app updates go out only through
`tools/release.mjs --apk` (section 4), signed with your update key.

The build includes `web/` as the factory content and the `UPDATE_PUBLIC_KEY`
from `android/gradle.properties`.

Building on your own computer instead also works: open the `android` folder in
Android Studio, or create `android/keystore.properties` (`storeFile`,
`storePassword`, `keyAlias=kids`, `keyPassword`) and run
`./gradlew assembleRelease` in `android/`.

## 3. Prepare the tablet (once)

Making the app "device owner" is what lets it lock the tablet. Android only
allows this on a tablet with **no accounts** on it, so:

1. Back up anything on the tablet, then factory reset it
   (Settings > General management > Reset).
2. Go through setup but **skip** signing in to Google and Samsung accounts.
   Connect to Wi-Fi.
3. Turn on Developer options (Settings > About tablet > Software information,
   tap Build number 7 times), then turn on USB debugging.
4. On your computer, with [platform-tools](https://developer.android.com/tools/releases/platform-tools)
   installed and the tablet plugged in:

```bash
adb install preschool-launcher-0.1.0.apk
```

```bash
adb shell dpm set-device-owner app.preschool.launcher/.AdminReceiver
```

5. Press Home. The launcher starts and locks. You can now add a Google account
   if you want one for yourself; device owner stays.

Turn USB debugging off again when done.

### Daily use

- **Parent area**: press and hold the small corner button for 3 seconds, then
  enter your PIN (you create it the first time).
- **Use the tablet yourself**: parent area > Device and data > Unlock tablet.
  It locks again when the screen turns off. (If Android has closed the
  launcher in the meantime, it locks at the next restart instead.)
- **Remove it**: parent area > Device and data > Remove kiosk control, then
  uninstall it like any app. If the parent area is ever unreachable, a factory
  reset also removes it.

### What the lock does

- The launcher is pinned (lock task): no home, recent apps or notification
  shade; the power menu still works.
- It is the home screen, including after a reboot.
- The web content can only load files from the app itself; every internet
  address is blocked inside it.
- Wi-Fi is turned off while the child uses it and on only for updates.
- Safe mode and adding users are blocked. Android system updates install
  between 1 and 5 am.

## 4. Releasing

Content-only release (most of the time): bump `web/pack.json` version, then:

```bash
node tools/release.mjs --channel stable --publish
```

App release (when `android/` changed): bump `VERSION_CODE` (and
`VERSION_NAME`) in `android/version.properties`, push, build the APK on GitHub
(section 2) and download it, then:

```bash
node tools/release.mjs --channel stable --apk path/to/preschool-launcher-<version>.apk --publish
```

`--publish` needs the GitHub CLI (`gh auth login`). Without it the script only
builds and signs into `dist/` so you can look first.

Test channel: an APK built with `UPDATE_CHANNEL=test` in
`android/gradle.properties` reads the `channel-test` release instead. Release
to it with `--channel test`.

An app can never be downgraded on Android. If an app release is bad, fix it and
release a higher `VERSION_CODE`. A bad content pack can be rolled back from the
parent area, and one that fails to start is rolled back by itself.

## 5. Voice clips

```bash
cd tools/voice && npm install kokoro-js && cd ../..
```

```bash
node tools/voice/generate.mjs
```

Record the letter sounds yourself as `web/content/en-US/audio/sound-s.mp3` and
so on (short and clean: "sss", not "suh"), then run the script again so they
are listed. Lines built from templates ("Seven and three make ten!") are
collected by playing the app in a browser and running `copy(voiceTodo())` in
the developer console; paste them into `tools/voice/lines.txt`.
