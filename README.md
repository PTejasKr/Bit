# bit

bit is an Android money assistant with an on-device ledger and optional Sarvam AI chat and voice.

![bit pixel rupee poster](assets/bit-poster.png)

## Install the Android preview

Open [Bit releases](https://github.com/PTejasKr/Bit/releases), download the APK from the release's Assets section, then open it on an Android phone. The preview requires Android 6 or later and a current Android System WebView.

The published APK is a debug preview. Android treats the current `com.bit.app` build as a separate app from the earlier `com.bachat.bit` preview. Their on-device data is separate. Debug builds made on different machines or CI runners can also use different signing keys.

## Use bit

- Set a monthly budget, record expenses, or paste a bank SMS. The budget screen shows actual spending against the monthly limit.
- Compare a bill against a reference price, check an autopay limit, or split a bill exactly to the paise.
- Open **Settings → Appearance** to choose **System**, **Light**, or **Dark**.
- Add your own Sarvam key in Settings for live chat, transcription, and speech. Basic budgeting and splits work offline. The key is stored on the device.

## Build and verify

Use Node.js 20 or later, JDK 21, and the Android SDK Platform 35 and build tools. Set `JAVA_HOME` and `ANDROID_HOME` to your local installations.

```sh
npm ci
npm test
npm run build:apk
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. GitHub Actions runs these checks for the default branch and pull requests, verifies the APK signature and packaged web files, and attaches tagged debug builds to preview releases.

This repository currently contains the Android project.
