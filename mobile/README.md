# Pick a Pic — App Store & Google Play version

**Name:** in the App Store and Google Play the app is called **Pick a Pic: Photo Booth**. Under the icon on people's phones it shows as **Pick a Pic**. (Other apps already use "Pick a Pic": a celebrity quiz and a children's communication app, so the longer store name keeps ours clearly different and easier to find.)

This folder is the **guest app** that anyone can download on their own iPhone, iPad or Android phone.
The **iPad booth** you take to events (admin password, events, gallery) is still the `public/` folder and works exactly as before.

| | Free | Pro (one-time $12.99) |
|---|---|---|
| Frames | 3 (Yellow Pop, Classic Noir, Polka Dot Strip) | All 15 |
| Frame color (15 colors or any color) | ✓ | ✓ |
| Your own text on the frame | – | ✓ |
| Watermark | small "pick a pic" badge | none |
| Ads | one full-screen ad between sessions (at most every 2 min) | none |
| Photo + stop-motion GIF, save & share | ✓ | ✓ |

Choices stay saved on the phone (frame, color, text, timer) until the person changes them, even after closing the app or restarting the phone. Only deleting the app clears them.

How it works for people: pick a frame → **Start** → **I'm ready!** → 4 photos with a countdown → **Photo** or **GIF** → **Save / Share** (Save Image, AirDrop, Messages, Instagram…). Photos never leave the phone unless the person shares them.

---

## What's in this folder

| | |
|---|---|
| `src/` | the app itself (screens, camera, ads, purchases). It reuses the frames, logo and GIF code from `public/`. |
| `src/config.js` | **the settings you fill in**: ad IDs, RevenueCat keys, which frames are free |
| `ios/` | the Xcode project (iPhone/iPad) |
| `android/` | the Android Studio project |
| `assets/` | app icon and launch screen (made from the logo) |
| `build.mjs` | puts the app together into `www/` |

`../public/privacy.html` and `../public/support.html` are the Privacy Policy and Help pages both stores ask for. They're live at
https://myrnacguerra.github.io/makerhub/privacy.html and https://myrnacguerra.github.io/makerhub/support.html.

---

## The accounts you need (do these first — some take a few days)

1. **Apple Developer Program** — $99/year. https://developer.apple.com/programs/enroll
   Sign up as an **Individual** with your Apple ID (two-factor authentication must be on). Approval usually takes 1–2 days.
2. **App Store Connect › Business** (after step 1) — accept the **Paid Apps Agreement** and add your **bank account and tax form** (W-9 if you're in the US). Without this you can't sell Pro.
3. **Google Play Console** — $25 once. https://play.google.com/console/signup
   Choose **Personal**. Google checks your ID, and asks you to confirm with the **Play Console app on an Android phone** (borrow one if you need to). This can take a few days.
4. **Google AdMob** — free. https://admob.google.com (use the same Google account). Add a **payments profile** so you get paid.
5. **RevenueCat** — free until you earn $2,500/month. https://app.revenuecat.com — this handles the Pro purchase on both stores.

---

## Part 1 — Get the app running on your iPhone (Mac)

1. Install **Xcode** from the Mac App Store (it's big: leave ~40 GB free). Open it once and let it install its extra parts.
2. Install **Node.js 24 LTS** from https://nodejs.org (the macOS installer).
3. Open **Terminal** and paste these lines one at a time:
   ```
   git clone https://github.com/myrnacguerra/makerhub.git
   cd makerhub
   git checkout claude/pick-a-pic-photobooth-att5j3
   cd mobile
   npm install
   npm run ios
   ```
   The last line builds the app and opens it in Xcode.
4. In Xcode, click **App** (blue icon, top left) › **Signing & Capabilities**:
   - **Team**: choose your name (sign in with your Apple ID if asked).
   - Click **+ Capability** › **In-App Purchase**.
5. Plug in your iPhone with a cable, choose it at the top of Xcode, and press **▶**.
   The first time, the iPhone asks you to turn on **Developer Mode** (Settings › Privacy & Security) and to trust your developer profile (Settings › General › VPN & Device Management).

Any time the app changes later: in Terminal, `cd makerhub/mobile`, `git pull`, `npm install`, `npm run ios`.

---

## Part 2 — Set up the Pro purchase

1. **App Store Connect** › **Apps** › **+ New App**
   - Platform iOS · Name **Pick a Pic: Photo Booth** (Apple tells you right away if a name is taken; once accepted, it's reserved for you. The name under the icon stays "Pick a Pic".)
   - Bundle ID **com.myrnacguerra.pickapic** · SKU `pickapic`
2. In the new app › **Monetization › In-App Purchases** › **+**
   - Type **Non-Consumable** · Reference name `Pro forever` · Product ID **`pickapic_pro_forever`**
   - Price **$12.99** · Display name **Pick a Pic Pro** · Description "All frames, your own text, no watermark, no ads."
   - Add a screenshot of the Go Pro screen (for Apple's reviewer).
3. **RevenueCat**: create a project **Pick a Pic**, then:
   - **Apps › + App Store app**: bundle ID `com.myrnacguerra.pickapic`, and follow RevenueCat's steps to add an **In-App Purchase Key** from App Store Connect.
   - **Product catalog › Entitlements › + New**: identifier **`pro`**. Attach the product `pickapic_pro_forever` to it.
   - **API keys**: copy the **Apple** public key (starts with `appl_`) into `src/config.js` › `STORE.keys.ios`.
   - Later, do the same for Google Play (key starts with `goog_`).

To test buying without paying: in App Store Connect › **Users and Access › Sandbox** create a sandbox tester, then buy Pro in the app on your iPhone (a run from Xcode or TestFlight) and sign in with the sandbox tester when asked.

---

## Part 3 — Set up ads

Until you do this the app shows Google's **"Test Ad"** ads (they earn nothing). That's normal for testing.

1. **AdMob › Apps › Add app** › iOS › "not listed yet" › name Pick a Pic. Copy the **App ID** (`ca-app-pub-…~…`).
2. In that app › **Ad units › Add** › **Interstitial**. Copy the **Ad unit ID** (`ca-app-pub-…/…`).
3. Repeat 1–2 for **Android**.
4. Put them in:
   - `ios/App/App/Info.plist` › `GADApplicationIdentifier` (iOS **App ID**)
   - `android/app/src/main/AndroidManifest.xml` › `com.google.android.gms.ads.APPLICATION_ID` (Android **App ID**)
   - `src/config.js` › `ADS.ios.interstitial` and `ADS.android.interstitial` (the **ad unit IDs**)
   - and set `ADS.testing` to `false` — **only for the build you publish**.
5. AdMob › **Privacy & messaging**: create a **European regulations (GDPR)** message and an **IDFA explainer** message for iOS. The app already shows them when needed.

Never tap your own real ads — Google can close your account for it. Keep `testing: true` while you test.

---

## Part 4 — Publish on the App Store

1. In Xcode: top menu **Product › Archive**. When it finishes: **Distribute App › App Store Connect › Upload**.
2. After ~15 minutes the build shows in App Store Connect › **TestFlight**. Add yourself and friends as testers to try it.
3. Fill in the App Store page:
   - **Screenshots**: iPhone 6.9" and iPad 13" (take them in the Simulator: Xcode › Open Developer Tool › Simulator, then ⌘S).
   - **Description**, **keywords**, **Support URL** (support.html) and **Privacy Policy URL** (privacy.html).
   - **App Privacy**: Data used to track you: *Identifiers (Device ID)* and *Usage Data (Advertising Data)* — used for *Third-Party Advertising* (Google AdMob). *Purchases (Purchase History)* — used for *App Functionality* (RevenueCat, to restore Pro). Photos: *not collected*.
   - **Age rating** questionnaire, **Price**: Free.
4. Under **In-App Purchases** on the version page, add **Pick a Pic Pro**, then **Submit for Review**. Apple usually answers within 1–2 days (it can be slower around the holidays).

## Part 5 — Google Play (closed test first)

New personal developer accounts must run a **closed test with at least 12 testers for 14 days in a row** before the app can be public. Testers can use the app the whole time, so it works for the holidays.

1. Install **Android Studio** (https://developer.android.com/studio). In Terminal: `cd makerhub/mobile`, `npm run android` (it opens Android Studio).
2. **Build › Generate Signed App Bundle** › Android App Bundle › **Create new** key store. **Back up the key store file and passwords** (e.g. in iCloud Drive and a password manager) — you need them for every update.
3. **Play Console › Create app**: name **Pick a Pic: Photo Booth**, App, Free.
4. **Testing › Closed testing › Create track** › upload the `.aab` file (it's in `android/app/release/`).
   Testers: make a Google Group or a list of 12+ Gmail addresses (friends and family who have Android phones). Send them the **opt-in link**; they must stay in for 14 days.
5. **Monetize › Products › In-app products** (needs a payments profile): Product ID **`pickapic_pro_forever`**, price $12.99. Then add the Play Store app in RevenueCat (service account steps are in RevenueCat) and paste the `goog_` key into `src/config.js`.
6. Complete **App content**: Privacy Policy URL, **Ads: yes**, Data safety (same answers as Apple's), content rating, target audience (13+).
7. After 14 days: **Production › Apply for production access**.

---

## Before each store upload — checklist

- [ ] `src/config.js`: real RevenueCat keys, real ad unit IDs, `ADS.testing: false`
- [ ] Info.plist and AndroidManifest: real AdMob **App IDs**
- [ ] Support email filled in on `public/support.html`
- [ ] Version number raised: Xcode › App › General › **Version** / **Build**; Android `android/app/build.gradle` › `versionCode` (+1 each upload) and `versionName`
- [ ] `npm run ios` (or `npm run android`) so the newest app is copied in

## Testing in a browser

`npm run dev`, then open http://localhost:5173/?dev=1 (`?dev=1` lets you "buy" Pro without a store, for testing only).
