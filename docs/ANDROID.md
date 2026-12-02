# Android app

The Android app is the same Tex-Trak web app, packaged with Capacitor. It talks to the same Supabase project, so curtains installed on a phone appear in the web app and the other way round.

**Install:** on the phone, open the web app and tap **Download the mobile app** (sign-in page, Home page and the side menu), or copy `Tex-Trak.apk` across. Then open it, open it, and allow "install unknown apps" for the app you opened it from (Files, Chrome, etc.). Sign in with the account the administrator gave you. The first time you scan, allow the camera.

## Rebuild

Needs JDK 21 and the Android SDK (platform 36, build-tools 36).

```bash
cd app && npm run build && npx cap sync android
cd android && ./gradlew assembleRelease
```

`cap sync` leaves the `downloads` folder out of the app (the `capacitor:copy:after` script), so the app never carries a copy of an earlier APK.

The release build is unsigned. Sign it with your own keystore (kept outside the repository, never committed):

```bash
BT=$ANDROID_HOME/build-tools/36.0.0
$BT/zipalign -f -p 4 app/build/outputs/apk/release/app-release-unsigned.apk aligned.apk
$BT/apksigner sign --ks <your.jks> --out app/public/downloads/Tex-Trak.apk aligned.apk
```

The signed file goes in `app/public/downloads/Tex-Trak.apk`, which is what the download link serves. Raise `versionCode` and `versionName` in `app/android/app/build.gradle` and `APK_VERSION` in `app/src/components/DownloadApp.tsx` for each release.

Keep the same keystore for every release, or phones will refuse to update over the old app.

## Offline

- **Scanning offline:** Install, Take down and Register work with no signal. Install and Take down only accept curtains on the phone's downloaded list. The phone checks each scan against the curtain list it last downloaded, shows the result at once, saves it, and sends it when the connection returns (every 20 seconds, when the network comes back, and when the app is reopened). Each saved scan carries its own id and the time it happened, so nothing is counted twice and the history keeps the true time.
- **Strip at the top:** shows "You are offline" or "Sending N scans", and turns red if the server refused a scan (for example the curtain was installed elsewhere in the meantime). Tap it to see every scan, with Try again / Remove.
- **Signing in offline:** a phone that has signed in once stays signed in, so it opens with no signal. The first sign-in on a phone needs a connection. A quick PIN (optional) locks the app and unlocks it offline; five wrong tries require a full sign-in.
- **Needs a connection:** generating labels, importing locations and changing the label format.

## Location

On first sign-in the app asks permission, then records the phone's location and shows a persistent notification while it does. The phone appears in **Super Admin → Trackers** (kind "Phone") named after the signed-in username; if someone else signs in on the same phone it is renamed. Movement shows on **Live map**.

**Background recording (version 2.3).** Recording is done by the app's own Android foreground service (`TrackerService`), not by the web page, so it carries on with the screen off, after the app is swiped away, and after the phone restarts. It saves points on the phone and sends them itself (every 20 to 30 seconds when there is signal) to `phone_report_key`, using a per-phone upload key issued at sign-in. The server keeps only a hash of the key; it can only add points for that one phone, and is removed at sign-out. A phone that has not moved is recorded every two minutes so the list shows it is still there. For this to survive in the background, the person must allow two settings, shown with buttons under **My account → This phone**: Location **Allow all the time**, and Battery **Unrestricted**. Some makers (Xiaomi, Huawei, Oppo, Samsung "sleeping apps") add their own battery lists; add Tex-Trak to "never sleeping" there too.

Needs migration `20261209_phone_upload_key.sql` applied before the app can send points. Version 2.5 adds the change-password alert for new accounts; 2.4 carried the redesigned screens, the locations list, eight reports, and per-person laptop location (migration `20261210_web_location_own_user.sql`).

## Notes

- Printing label sheets is done from the web app on a computer.
- Support: surya@circai.co.uk
