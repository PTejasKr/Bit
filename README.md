# bit

bit is an Android money assistant with an on-device ledger and optional Sarvam AI chat and voice.

![bit pixel rupee poster](assets/bit-poster.png)

## Demo Video

<p align="center">
  <a href="assets/bit_demo.mp4">
    <img src="assets/bit_preview.gif" alt="bit Android Money Assistant Demo" width="100%" />
  </a>
</p>

> **[Watch / download the full 1080p 30 fps narrated demo (`assets/bit_demo.mp4`, 39.3 s, 8.82 MB)](assets/bit_demo.mp4)** — built from live interactive browser captures using [Knit](https://github.com/PTejasKr/Knit). · [Subtitles (`.srt`)](assets/bit_demo.srt)

## Install the Android preview

Open [Bit releases](https://github.com/PTejasKr/Bit/releases), download the APK from the release's Assets section, then open it on an Android phone. The preview requires Android 6 or later and a current Android System WebView.

Download **bit-android.apk** from v1.1.1 or later. These releases use the same signing certificate so future APKs can update in place. Older previews used different certificates. The signed release uses a new Android package and can be installed alongside the old preview.

### Recover expenses from an old preview

Keep the old app installed until you verify your recovered records. If the old app has no backup button, use a computer with Node.js 22 or later and [Android Platform Tools](https://developer.android.com/tools/releases/platform-tools).

1. Connect your phone to the computer, authorize USB debugging, and open the old Bit preview on the phone.
2. From this checkout, run `node scripts/recover-android.mjs bit-recovery.json`. For the older `com.bachat.bit` package, pass it as a second argument. If ADB is outside your PATH, set `BIT_ADB` to its executable path.
3. Copy the file to your phone. In the new Bit app, open **Settings → Backup & recovery** and choose the file. Review the preview and tap **Restore backup**.
4. Verify the budget and entries in the new app. Turn off USB debugging after the transfer.

The recovery helper reads the saved wallet from a running debuggable Bit preview. The file contains the monthly budget and expense records. Keep it private. If Android already removed the old app and its data, recovery requires a previously saved backup.

## Use bit

- Ask about your budget, open a tool by command, or describe an expense. Bit asks you to review the merchant and amount before saving.
- Ask “How much did I spend on Uber last month?” or “Show expenses yesterday.” Supported spending questions use the saved ledger on-device. Edit an entry from **Budget & expenses**, or use **Settings → Backup & recovery** to save and restore your records.
- Compare a bill against a reference price, check an autopay limit, or split a bill exactly to the paise.
- Open **Settings → Appearance** to choose **System**, **Light**, or **Dark**.
- Add your own Sarvam key in Settings for live chat and voice. Voice sends 100 ms audio frames while you speak and shows a transcript you can correct before sending. Without a key, budgeting, expense entry, splits, and supported navigation commands work on-device.
- Choose **Language** to set voice and reply language separately from the app menus. Saaras supports 23 speech languages, including Marathi, Bengali, Gujarati, and Telugu. Marwari is an option for typed chat. For Marwari speech, Bit uses automatic detection and lets you correct what it heard. See [Sarvam’s supported languages](https://docs.sarvam.ai/api/getting-started/supported-languages).

## Build and verify

Use Node.js 20 or later, JDK 21, and the Android SDK Platform 35 and build tools. Set `JAVA_HOME` and `ANDROID_HOME` to your local installations.

```sh
npm ci
npm test
npm run build:apk
```

The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. For a signed local release, set `BIT_SIGNING_KEYSTORE` to the release PKCS#12 file and `BIT_SIGNING_PASSWORD` to its password, then run `npm run build:release`.

GitHub Actions builds debug APKs for review. A version tag builds the signed release using repository secrets, verifies its signer against `scripts/bit-release-signer.txt`, compares the packaged web files with the source, and publishes `bit-android.apk`. Retain the original release key for future updates.

This repository currently contains the Android project.
