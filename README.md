# bit

An obsidian & cyan, 8-bit rupee (`₹`) **AI money assistant for Android** powered by **Sarvam AI** — with the entire UI bundled natively inside the APK.

![bit 8-bit rupee poster](assets/bit-poster.png)

## Features
- **Chat + Voice First Home:** Ask about your spending in English or Hindi/Hinglish (`Calm`, `Friendly`, or `Funny` tone), speak via `saaras:v4`, and hear spoken replies via `bulbul:v4-flash` (with device TTS fallback).
- **Offline-First Local Commands:** Works immediately out of the box for logging expenses (`Spent ₹240 on Swiggy`), parsing pasted bank SMS, exact paisa splits (`Split ₹1200 between 3`), and daily budget briefings.
- **Built-in Slide-Up Sheets:**
  - **Budget & Expenses:** Monthly limit, spend meter, expense entry & SMS auto-parser, recent history.
  - **Bill Check & Autopay Guard:** Compare quoted vs. fair MRP with ready-made counter-offer wording + pre-PIN autopay trap check.
  - **Split a Bill:** Exact integer-paise division, WhatsApp copy text, and `upi://pay` deep link.
  - **Settings:** Enter your `SARVAM_API_KEY` once — stored strictly on-device, never embedded in this repo or APK.

## Security Note
This repository and its APK builds **never** embed a live `SARVAM_API_KEY`. Enter your key once inside **bit → Settings** so it stays strictly on your phone.

## Build APK Locally
Requirements: Node.js 20+, JDK 21, and Android SDK 34/36.

```powershell
npm install
npx cap sync android
$env:JAVA_HOME = "C:\Program Files\Microsoft\jdk-21.0.13.103-hotspot"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
cd android
.\gradlew.bat assembleDebug
```

The signed debug APK is produced at `android/app/build/outputs/apk/debug/app-debug.apk`.
