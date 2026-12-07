# App Store Connect Submission Guide
## Specialty Crop Dashboard

---

## 1. App Store Metadata

### App Name
```
Specialty Crop Dashboard
```
_(24 / 30 characters)_

---

### Subtitle
```
USDA Market Prices & Trends
```
_(27 / 30 characters)_

---

### Description
```
Track official USDA specialty crop market prices — all in one place, updated daily.

Specialty Crop Dashboard gives farmers, growers, and produce professionals instant access to real pricing data for fruits, vegetables, nuts, potatoes, and onions across three market types: Terminal, Shipping Point, and Retail.

PRICE DATA & CHARTS
• Prices from USDA Agricultural Marketing Service (AMS) Market News reports, updated daily
• Waterfall view of Terminal, Shipping Point, and Retail prices side by side, with the change since the last period
• Daily, 7-day, 30-day, or any custom date range
• Price trends over 3 months, 6 months, 1 year, and 2 years, with long ranges in inflation-adjusted dollars
• Choose which package sizes go into each price; tap ⓘ on any price to see exactly how it was calculated
• The latest USDA market note for each crop

FILTERING & WATCHLIST
• Filter by category, commodity, variety, organic or conventional, package, origin, and district
• Watchlist to track your most important crops across sessions
• Cascading filters update instantly with no loading delays

BUILT FOR THE FIELD
• Works in light and dark mode
• Offline-friendly: filter options load without an internet connection
• Clean, fast interface designed for quick price lookups

Data is sourced exclusively from the USDA MARS (Market News) API and refreshed daily. No account or sign-up required.
```
_(about 1,150 / 4,000 characters)_

---

### Keywords
```
USDA prices,farm market,produce prices,commodity,agriculture,fruit,vegetable,nuts,terminal market
```
_(96 / 100 characters — do not repeat words from the app name or subtitle)_

**Keyword rationale:**
- **USDA prices** — the defining data source; farmers and buyers search specifically for USDA data
- **farm market** — broad intent match for the target audience
- **produce prices** — high-relevance search term for buyers and growers
- **commodity** — used by professionals in the ag industry
- **agriculture** — broad category anchor
- **fruit / vegetable / nuts** — the three main crop categories in the app
- **terminal market** — specific market type that trade professionals search for

---

### App Category
| Field | Value |
|---|---|
| Primary Category | Business |
| Secondary Category | Reference |

---

### Age Rating
**4+** — No objectionable content. No user-generated content visible to others. No unrestricted web access.

---

### Copyright
```
© 2026 Anthony Lamas
```
_(Update to your legal entity name if applicable)_

---

### Support URL
You need a publicly accessible URL. The GitHub Pages site that hosts the privacy policy works:
```
https://alamaspersonal.github.io/SpecialtyCropDashboard/
```

### Privacy Policy URL
The privacy policy is live at **https://alamaspersonal.github.io/SpecialtyCropDashboard/**. GitHub Pages serves it from `docs/index.html` on `main`, which is a copy of the root `privacy-policy.html` — edit both together.

Enter that URL in the Privacy Policy URL field in App Store Connect and in Play Console.

---

## 2. Privacy Nutrition Label

Apple requires you to declare data practices for your app **and all third-party SDKs** bundled in it. This section reflects what the app actually does based on its code.

### Summary

**This app collects no data.** Select "No Data Collected" in App Store Connect.

Here is the reasoning for each data type Apple asks about:

---

### Data Types — Detailed Breakdown

| Data Type | Collected? | Reasoning |
|---|---|---|
| **Contact Info** (name, email, phone, address) | ❌ No | The display name entered in Account screen is stored locally on-device only via AsyncStorage. It is never transmitted anywhere. |
| **Health & Fitness** | ❌ No | Not applicable. |
| **Financial Info** | ❌ No | Not applicable. |
| **Location** | ❌ No | The app does not request location permissions. |
| **Sensitive Info** | ❌ No | Not applicable. |
| **Contacts** | ❌ No | Not applicable. |
| **User Content** (photos, videos) | ❌ No | Profile photo selected via `expo-image-picker` is stored only as a local URI in AsyncStorage. The image is never uploaded, transmitted, or accessible outside the device. |
| **Browsing History** | ❌ No | Not applicable. |
| **Search History** | ❌ No | Not applicable. |
| **Identifiers** (User ID, Device ID) | ❌ No | There is no user account system. No user ID is created or transmitted. The Supabase client uses an anonymous public key only. |
| **Purchases** | ❌ No | The app is free with no in-app purchases. |
| **Usage Data** (product interaction) | ❌ No | No analytics SDK is present (no Firebase Analytics, Amplitude, Mixpanel, Segment, etc.). Filter selections and navigation are not transmitted. |
| **Diagnostics** (crash data, logs) | ❌ No | No crash reporting SDK is present (no Sentry, Bugsnag, etc.). |

---

### Third-Party SDK Review

| SDK / Service | Data Practice |
|---|---|
| **Supabase JS** (`@supabase/supabase-js`) | The app makes anonymous read-only queries to your Supabase project using the public anon key. No user identifier is sent. Supabase may log IP addresses server-side as part of normal infrastructure operation — this is standard for any internet service and is not considered "data collection" under Apple's guidelines. |
| **AsyncStorage** (`@react-native-async-storage/async-storage`) | All data (display name, profile image URI, watchlist, theme preference, onboarding state) stored locally on device. Nothing is transmitted. |
| **expo-image-picker** | Accesses photo library with user permission. Selected image URI stored locally only. |
| **React Navigation, Skia, Victory Native, Reanimated, Gesture Handler** | UI/rendering libraries with no data collection. |
| **Expo SDK** (base) | A standalone production Expo app does not include Expo's development telemetry. No analytics are bundled at runtime. |

---

### What to Enter in App Store Connect

Navigate to **Your App → App Privacy** and answer as follows:

1. **"Do you collect data from this app?"** → Select **No**
2. Click **Publish** once reviewed

That's it. Because no data is collected, you will not need to fill out data type cards or link data to identity.

> **Note for the future:** If you ever add crash reporting (e.g., Sentry), user accounts, or analytics, you will need to update this label before releasing the next version.

---

## 3. iOS Build Settings

| Setting | Value | Where |
|---|---|---|
| Bundle ID | `com.farmeconlab.specialtycrops` | Xcode target → Signing & Capabilities (also `app.json` → `ios.bundleIdentifier`) |
| Team | `5FTX4YA8U5` | Xcode target → Signing & Capabilities |
| Name under the icon | Specialty Crop Dashboard | `Info.plist` `CFBundleDisplayName` (also `app.json` → `ios.infoPlist`) |
| Version / build | 1.0.0 / 1 | `Info.plist` `CFBundleShortVersionString` / `CFBundleVersion` — raise the build number for every upload |
| Minimum iOS | 15.1 | Xcode target → General → Minimum Deployments. Xcode may offer to raise it; keep 15.1 |
| Devices | iPhone and iPad | `supportsTablet: true` — App Store Connect then requires iPad screenshots too |
| Export compliance | Exempt (HTTPS only) | `ITSAppUsesNonExemptEncryption = NO` in `Info.plist`, so uploads skip the encryption question |

The `ios/` folder is committed and is what Xcode builds, so change settings there; keep `app.json` matching so a future `expo prebuild` doesn't undo them.

### Archive and upload from Xcode
1. `cd phone_frontend && npm install && cd ios && pod install`
2. Open `phone_frontend/ios/SpecialtyCropDashboard.xcworkspace` (the workspace, not the `.xcodeproj`).
3. Make sure `phone_frontend/.env` has the Supabase URL and anon key — the release bundle is built from it.
4. Select **Any iOS Device (arm64)**, then **Product → Archive**.
5. In the Organizer: **Distribute App → App Store Connect → Upload**.

---

## 4. Checklist Before Submitting

- [x] Privacy policy hosted at a public URL (see Section 1)
- [x] Photo library purpose string explains the use (profile picture, stays on device)
- [x] App icon 1024×1024 PNG with no alpha channel
- [x] Export compliance answered in `Info.plist`
- [ ] Support URL entered in App Store Connect
- [ ] App record created in App Store Connect with bundle ID `com.farmeconlab.specialtycrops`
- [ ] Build archived and uploaded from Xcode (or `eas submit --platform ios`)
- [ ] Screenshots: iPhone 6.9" and iPad 13"
- [ ] Age rating questionnaire completed (all answers: No → 4+)
- [ ] Copyright field filled in
- [ ] App Privacy answered: "No data collected"

---

*Updated December 2026 for Specialty Crop Dashboard v1.0*
