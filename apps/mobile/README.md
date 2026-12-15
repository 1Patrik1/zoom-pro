# Zoom Pro Montér — mobilní aplikace

> Bezpečnostní poznámka k offline frontě (ověřeno ve vzdáleném `main` k 2026-10-24): odhlášené a cizímu uživateli patřící položky se při přehrání nesmějí odeslat pod aktuálním účtem; token se nesmí ukládat do IndexedDB. Podrobnosti a omezení jsou v [aktuálním auditu](../../docs/REPOSITORY-AUDIT-2026-10-24.md).

Nativní Android/iOS + PWA aplikace pro montéry postavená na **Capacitor 6 + React 18 + Vite + Tailwind**.

## Funkce
- 🔐 **Přihlášení** proti Zoom Pro backendu (JWT)
- ⏰ **Docházka s GPS** (foreground + background location, kontrola radiusu)
- 📖 **Deník** s fotkami z kamery (offline queue)
- 📷 **AI AutoDetect** — foto → Gemini Vision změří chybějící kus (Ø, sklon, přesah)
- 🧾 **Můj výkaz** (Montér) — hodiny × sazba
- 🏗️ **Projekty** s navigací (Google Maps deep link)
- 🔄 **Offline queue** (IndexedDB) — vše se pak sesynchronizuje jedním klikem
- 🔔 **Push + lokální notifikace**
- 📴 **PWA** — jde nainstalovat i z prohlížeče bez Play Store

## Struktura
```
apps/mobile/
├─ src/
│  ├─ App.jsx              # root + navigace
│  ├─ main.jsx
│  ├─ components/TabBar.jsx
│  ├─ screens/             # Home, Login, Attendance, DailyLog, AutoDetect, Invoices, Projects, Sync, Settings
│  ├─ lib/                 # api.js, storage.js, media.js
│  └─ styles/index.css
├─ android/                 # nativní projekt včetně Gradle Wrapperu
├─ capacitor.config.json
├─ package.json
├─ tailwind.config.js
└─ vite.config.js
```

## Instalace
```bash
cd apps/mobile
npm install
npx cap add ios          # jednorázově (macOS)
```

## Development
```bash
npm run dev              # spustí Vite dev server (PWA v prohlížeči)
```

## Build Android APK
Nativní projekt Android je součástí zdrojů; `cap add android` znovu nespouštěj.
Použij Node.js 22, JDK 17 nebo 21 a Android SDK (`platforms;android-35`,
`build-tools;34.0.0`; pro ověření navíc `build-tools;35.0.0` a `platform-tools`).

```bash
cd apps/mobile
npm ci
export ANDROID_HOME=/absolute/path/to/android-sdk
npm run android:apk
```

Výstup: `android/app/build/outputs/apk/debug/app-debug.apk` (pouze ladicí sestavení).
APK ověříš příkazem `python3 android/verify-debug.py`, který potřebuje také `build-tools;35.0.0`.
Příkaz znovu sestaví aktuální webové zdroje bez souborů `.env`, provede `cap sync android`
a použije vlastní vygenerovaný ladicí klíč. Nepoužívá produkční podpis ani Firebase konfiguraci.
Gradle přebírá hlavní manifest z `android/AndroidManifest.xml`; manifest pod
`android/app/src/main/` doplňuje aktivitu a `FileProvider` pro varianty debug i release.
ID balíčku přebírá z `capacitor.config.json`, název verze z `package.json`.
Klíč a stav Androidu lze umístit přes `ZOOM_PRO_ANDROID_STATE`, mezipaměť Gradle přes
`ZOOM_PRO_GRADLE_HOME`. Výchozí adresáře `zoom-pro-android-debug` a
`zoom-pro-android-gradle` jsou vedle repozitáře. Bez `ANDROID_HOME` nebo `ANDROID_SDK_ROOT`
se použije sourozenecký adresář `android-sdk`.

Nebo přes Android Studio:
```bash
npm run cap:android      # otevře projekt v Android Studiu
```

## Build iOS
```bash
npm run cap:ios          # otevře v Xcode, tam Archive → App Store / TestFlight
```

## Konfigurace backendu
Po prvním spuštění nastav v aplikaci **Server URL** (Login → Server URL). Default: `https://api.zoom-pro.app`.

Backend musí povolit CORS z `capacitor://localhost` a `https://localhost`:
```js
// apps/backend/.env
CORS_ORIGIN=http://localhost:5173,capacitor://localhost,https://localhost
```

## Automatická GPS docházka na pozadí

V mobilní aplikaci otevři **Integrace → Auto docházka (geofence) → Zapnout** a povol přístup k poloze **Vždy / na pozadí**. Funkce funguje pro účty montérů a jen pro aktivní, přiřazené projekty s režimem GPS **Automaticky** nebo **Kombinace** a nastavenými souřadnicemi. Příchod se zaznamená při vstupu do poloměru projektu během směny; odchod při opuštění projektu nebo konci směny. Při ztrátě sítě se docházka uloží do synchronizační fronty a odešle pod stejným účtem.

Geofence se spravuje nativním pluginem, takže sledování funguje při zamknuté obrazovce a při běžném přepnutí aplikace na pozadí. Pro spolehlivé používání musí být aplikace nainstalovaná jako nativní Android/iOS aplikace; web/PWA nemůže zajistit GPS na pozadí. U Androidu zkontroluj systémové oprávnění „Povolit vždy“ a případné omezení baterie výrobce telefonu. Vynucené ukončení aplikace nebo odebrání oprávnění může sledování přerušit.

Při přípravě nativních platforem spusť `npx cap sync`. Androidový manifest `android/AndroidManifest.xml` deklaruje oprávnění pro polohu na pozadí; po sestavení ověř, že je obsahuje i sloučený manifest v APK. Pro iOS po `npx cap add ios` zapni v Xcode **Background Modes → Location updates** a **Background fetch** a přidej do `ios/App/App/Info.plist` popisy pro „When In Use“, „Always“ a Motion. Release build pluginu vyžaduje platný Transistorsoft licenční klíč v nativní konfiguraci; debug build lze vyzkoušet bez něj.

## Push oznámení

Oznámení zapni v aplikaci **Nastavení → Notifikace** a povol systémové oznámení i zvuk. Registrace uloží token zařízení na backend; Android používá kanál `zoom-pro-alerts` se systémovým zvukem. Backend musí mít nastavené `FCM_PROJECT_ID` a `FCM_SERVICE_ACCOUNT_JSON` (v produkci přes chráněné proměnné serveru). Pro Android přidej Firebase konfiguraci do nativního projektu; pro iOS nakonfiguruj APNs/Firebase ve Xcode. Bez nativní konfigurace, oprávnění a FCM údajů se oznámení na pozadí nedoručí. Režim Nerušit, vypnutý zvuk kanálu nebo systémové „Vynutit ukončení“ mohou doručení či zvuk potlačit.

Push je zapojen pro projektový chat, chat podpory, žádosti o licenci a registrace firem a členů. Zprávy se doručují jako push, nikoli SMS. Web/PWA používá Web Push: nastav v kořenovém `.env` `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` a `VAPID_SUBJECT`; klíče vygeneruje příkaz `node --input-type=module -e "import webPush from 'web-push'; console.log(webPush.generateVAPIDKeys())"` (soukromý klíč nikomu neposílej). Potom obnov backend a frontend přes Compose a v aplikaci otevři **Nastavení → Zapnout push na tomto zařízení**. Upozornění mohou přijít i při zavřené PWA; zvuk a vibrace řídí také nastavení systému/prohlížeče. Melodii alarmu lze nastavit v mobilním Nastavení.

## Podepsání APK pro Play Store
```bash
cd android
keytool -genkey -v -keystore zoom-pro.keystore -alias zoom-pro -keyalg RSA -keysize 2048 -validity 10000
./gradlew bundleRelease   # vytvoří app-release.aab pro Play Console
```

## Publikace
- **Play Store**: nahraj `app-release.aab` do Play Console
- **App Store**: v Xcode Product → Archive → Distribute → App Store Connect
- **Direct APK**: sdílíš `app-debug.apk` (např. přes web / QR kód)
- **PWA**: uživatel klikne "Přidat na plochu" v prohlížeči
