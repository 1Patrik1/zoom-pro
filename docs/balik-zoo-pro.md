# Aktualizovaný balík ZOO-PRO

Výchozí revize: `503a3f5` repozitáře `1Patrik1/zoom-pro` plus obě předchozí sady změn (moduly, katalog, 3D kolena a větvení) a tato aktualizace (daň z příjmů 2026, poloměr GPS docházky 0–1 000 m, Android projekt).

ZIP obsahuje zdroje webu, backendu, mobilní aplikace a Android projektu, databázové migrace, konfigurační šablony, testy a sestavené klienty ve složce `sestaveni/`. Neobsahuje produkční `.env`, databázová nebo uživatelská data, původní podpisový klíč, přihlašovací údaje, cache ani přibalené závislosti. Kontrolní součty SHA-256 jsou v `SHA256SUMS.txt`.

## Použití zdrojů

1. Použij Node.js 22. V kořeni spusť `npm ci`, pro mobilní část také `npm --prefix apps/mobile ci`.
2. Nakonfiguruj vlastní hodnoty podle `.env.example`. Před nasazením vytvoř zálohu existující databáze a ověř migrace na její kopii. Postup je v `INSTALL.md`.
3. `npm run build` sestaví hlavní web; `npm --prefix apps/mobile run build` sestaví mobilní web. Pro Android je v `apps/mobile/android/` Gradle projekt a skript `build-debug.sh`. Ten vyžaduje Android SDK s platformou 35 a Build Tools 34.0.0.
4. APK, pokud je přiloženo v `android-apk/`, je zkušební sestavení podepsané testovacím certifikátem. Není aktualizací přes existující produkční instalaci podepsanou jiným certifikátem. Nativní GPS a přihlášení proti cílovému serveru ověř na zařízení. Push vyžaduje vlastní nastavení projektu Firebase.

Další informace: [daň a GPS](aktualizace-dan-a-gps.md), [detail GPS](project-gps-radius.md), [interní podpis](internal-signature-capture.md).
