# Synchronizace aktuální verze Zoom Pro — 25. 10. 2026

## Verze a distribuce

- Root, web, backend a mobilní aplikace používají verzi `1.1.0`.
- Android manifest aplikace při této aktualizaci používá `versionCode 2` a `versionName 1.1.0`, takže lze novou APK nainstalovat jako aktualizaci předchozího buildu.
- Mobilní projekt zůstává samostatným npm projektem s vlastním `apps/mobile/package-lock.json`; web a backend sdílejí root workspace a `package-lock.json`.

## Aktuální databázové schéma

Migrátor `scripts/db-migrate-all.mjs` načítá všechny kořenové soubory `NNN_*.sql` automaticky a vzestupně. Aktuální poslední migrace je `023_project_shift_break_policy.sql`.

Migrace 023 sjednocuje výchozí směnu projektu na 07:00–15:30, výchozí geofence na 20 m a automatický režim GPS. Uloženým směnám nastaví 30minutovou pauzu do délky 9 hodin včetně a hodinovou pauzu pro delší směny. Pro automatický GPS režim omezí poloměr na 15–20 m. Časy a polohu nadále spravuje vedoucí v projektu.

Před nasazením změny do existující databáze pořiď zálohu a spusť pouze oficiální migrátor:

```bash
npm run db:backup
npm run db:migrate:all
```

Produkční Docker Compose používá stejný migrátor před spuštěním backendu. Dokumentace potvrzuje obsah pracovního stromu, nikoli stav vzdálené databáze.

## Docházka a mobilní GPS

Přiřazení člena k projektu je zdrojem seznamu projektů pro automatickou docházku. Mobilní klient používá projektový čas směny a GPS poloměr; sběr je naplánován od 30 minut před začátkem do 10 minut po konci. Události příchodu a odchodu se odvozují od vstupu do geofence a jejího opuštění nebo konce směny. Offline záznamy se synchronizují pod ověřeným vlastníkem.

Režim na pozadí vyžaduje nativní instalaci a systémové oprávnění polohy na pozadí. Web/PWA ani právě vytvořený APK artefakt samy o sobě nepotvrzují provoz GPS na konkrétním telefonu.

## Kalkulačka a import modelů

Webový frontend obsahuje kalkulační logiku VZT/voda/topení, editor 3D tras a importní cestu PDF/DXF/vybraných CAD formátů do scén 3D. PDF se vkládá jako plocha, DXF převádí podporované 2D entity a STEP/IGES/BREP se převádějí na trojúhelníkovou síť; import nepřenáší parametrickou historii a nezaručuje automatický převod každé entity.

## Build a provoz

```bash
npm ci
npm run build
npm ci --prefix apps/mobile
npm run build --prefix apps/mobile
npm run android:apk
```

Android projekt je verzovaný v `apps/mobile/android`; lokální SDK cesta a vygenerované soubory zůstávají ignorované podle jeho `.gitignore`. Reprodukovatelnost prostředí závisí na podporovaném JDK/Android SDK a na nativních Firebase/APNs tajemstvích pro push. Podrobnosti jsou v [mobilním návodu](../apps/mobile/README.md), [instalaci](../INSTALL.md) a [go-live checklistu](FINIS-GO-LIVE-CHECKLIST.md).

## Synchronizace balíčků

Po úpravě manifestu root workspace se lockfile aktualizuje z rootu pomocí `npm install --package-lock-only --ignore-scripts`. Mobilní lockfile aktualizuj příkazem `npm install --package-lock-only --ignore-scripts --prefix apps/mobile`. Do root workspaces nepřidávej mobilní projekt bez současného sloučení jeho samostatného instalačního a CI toku.
