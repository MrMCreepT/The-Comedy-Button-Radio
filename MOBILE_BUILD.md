# Mobile Store Build Guide (iOS & Android via Capacitor)

This app is configured to run **100% standalone on iOS and Android with no backend server required**:
- Live RSS feeds for **The Comedy Button** (Libsyn) and **The X Button** (Anchor/Spotify) are fetched directly on the device using Capacitor's native HTTP engine (`CapacitorHttp`), bypassing browser CORS.
- The 24/7 synchronized radio schedule is calculated locally on the device so every listener stays in sync worldwide.
- Episode audio streams directly from the podcast CDNs and offline downloads save directly to on-device storage.
- Bundled static snapshots (`public/data/*.json`) are included in the app package as an instant offline fallback.

---

## Prerequisites
- **Node.js 20+**
- **For iOS (App Store):** A Mac with **Xcode** installed + an Apple Developer account ($99/year).
- **For Android (Google Play):** **Android Studio** (Mac, Windows, or Linux) + a Google Play Developer account ($25 one-time).

---

## 1. Install Dependencies & Build Web Assets

After exporting/downloading this project to your computer:

```bash
npm install
npm run build:mobile
```

---

## 2. Add iOS & Android Native Projects

Install the platform packages and generate the native projects (only needed once):

```bash
npm install @capacitor/ios @capacitor/android
npx cap add ios
npx cap add android
```

Whenever you make changes later, rebuild and copy them into both native projects with one command:

```bash
npm run cap:sync
```

---

## 3. Enable Background Audio (Important for Podcast Apps)

### iOS (Xcode)
1. Open the iOS project:
   ```bash
   npx cap open ios
   ```
2. Select the **App** target -> **Signing & Capabilities** -> **+ Capability** -> add **Background Modes**.
3. Check **Audio, AirPlay, and Picture in Picture**.
4. Set your **Team** and unique **Bundle Identifier** (e.g. `com.yourname.comedybutton` — match it in `capacitor.config.ts`).
5. Add your 1024×1024 app icon in `Assets.xcassets/AppIcon`.
6. Archive & upload via **Product -> Archive -> Distribute App -> App Store Connect**.

### Android (Android Studio)
1. Open the Android project:
   ```bash
   npx cap open android
   ```
2. Update your `applicationId` in `android/app/build.gradle` if you changed `appId` in `capacitor.config.ts`.
3. Generate launcher icons via **Right-click `res` -> New -> Image Asset** using `public/pwa-512x512.png`.
4. Build a signed App Bundle (`.aab`) via **Build -> Generate Signed Bundle / APK** and upload it in Google Play Console.

---

## App Store Review Tip
Make sure you have permission or represent the podcast owners if publishing publicly under official branding, or publish privately/via TestFlight & Google Play Internal Testing for personal use.
