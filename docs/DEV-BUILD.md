# Dev build (Android, EAS)

Matinee uses an Android **EAS development build** (dev client), not Expo Go.

## Prereqs
- Node/npm installed. Windows PowerShell.
- Android phone (developer mode) and USB/Wi-Fi on same network as your PC.
- Expo account (free) and EAS CLI access via npx.

## 1) Log in
In `app/`:
- `npx eas login`

## 2) Link/init the EAS project
In `app/` (first time only):
- `npx eas init`
This links the local app to your EAS project. Do not commit secrets.

## 3) Build the Android dev APK (cloud)
In `app/`:
- `npx eas build --profile development --platform android`
This uses `eas.json` profile `development` (developmentClient, internal, apk).

## 4) Download and install
- Open the build link EAS prints (or expo.dev builds page).
- Download the APK to your phone and install it (allow install from unknown source if prompted).

## 5) Start Metro for the dev client
In `app/`:
- `npx expo start --dev-client --port 8082`
Make sure the Matinee server is running on port 3100.

## 6) Connect the phone
- Phone and PC must be on the same Wi-Fi.
- Open the installed Matinee dev build and connect to the Metro URL shown in terminal.
- If auto-discovery fails, enter your PC IP manually.

Find your PC local IP (PowerShell):
- `Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.*' } | Select-Object IPAddress, InterfaceAlias`

If needed, set the API URL before starting Expo:
- `$env:EXPO_PUBLIC_API_URL = "http://<YOUR-PC-IP>:3100"`

## Troubleshooting
- **Same Wi-Fi:** phone and PC on same network; no VPN blocking local LAN.
- **Windows Firewall:** allow inbound TCP ports **8082** (Metro) and **3100** (API) for private networks.
- **Red error screen:** read the top message; usually Metro not running, wrong IP, or server not reachable.
- **API unreachable:** confirm `http://<YOUR-PC-IP>:3100/health` loads from phone browser; start server with `npm run dev` in `server/`.
- **Stuck bundle:** stop Metro and restart with `npx expo start --dev-client --port 8082 --clear`.
- **Wrong app:** Expo Go will not work for this phase; use the installed Matinee dev build.
## When you must rebuild the dev build

These packages are native, so the Phase 7 APK does not contain them and a new EAS build is needed after this phase:
- `expo-secure-store`
- `expo-web-browser`
- `@shopify/flash-list`
- `react-native-qrcode-svg`
- `@sentry/react-native`

If you only changed JavaScript/TypeScript, you can reload Metro. If you added or changed a native package or config plugin, rebuild and reinstall the dev APK before testing on device.
