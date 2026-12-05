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

Needs Android Studio (or the Android SDK plus JDK 17).

1. Make an app signing keystore once (also keep it safe; Android only installs
   an update signed with the same keystore):

```bash
keytool -genkeypair -v -keystore android/release.jks -alias kids -keyalg RSA -keysize 4096 -validity 10000
```

2. Create `android/keystore.properties` (git-ignored):

```
storeFile=release.jks
storePassword=...
keyAlias=kids
keyPassword=...
```

3. Build:

```bash
cd android && ./gradlew assembleRelease
```

The APK is `android/app/build/outputs/apk/release/app-release.apk`. The
current `web/` folder is bundled inside it as the factory content.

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
adb install android/app/build/outputs/apk/release/app-release.apk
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
`VERSION_NAME`) in `android/version.properties`, build the release APK, then:

```bash
node tools/release.mjs --channel stable --apk android/app/build/outputs/apk/release/app-release.apk --publish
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
