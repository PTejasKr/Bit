# bit

bit is an Android money assistant with an on-device ledger and optional Sarvam AI chat and voice.

![bit pixel rupee poster](assets/bit-poster.png)

## Install the Android preview

Open [Bit releases](https://github.com/PTejasKr/Bit/releases), download the APK from the release's Assets section, then open it on an Android phone. The preview requires Android 6 or later and a current Android System WebView.

The published APK is a debug preview. Android treats the current `com.bit.app` build as a separate app from the earlier `com.bachat.bit` preview. Their on-device data is separate. Debug builds made on different machines or CI runners can also use different signing keys.

## Use bit

- Ask about your budget, open a tool by command, or describe an expense. Bit asks you to review the merchant and amount before saving.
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

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. GitHub Actions runs these checks for the default branch and pull requests, verifies the APK signature and packaged web files, and attaches tagged debug builds to preview releases.

This repository currently contains the Android project.
