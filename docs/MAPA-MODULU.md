# ZOOM-PRO — Mapa modulů, API, migrací a integračního stavu

> **Zdroj:** `docs/zoom-pro-mapa-modulu.xlsx`
> **Stav repozitáře:** Větev `main`, všechny migrace 001–038 integrovány.

---

## 1. Dashboard přehledu

### ZOOM-PRO — Dashboard stavu modulů a migrací

*Dynamický přehled napojený vzorci na listy 'Mapa modulů' a 'Migrace 023-038' | Odškrtáváním se vše automaticky přepočítá*

- **Celkem modulů**: Hotovo (ANO) — Zbývá (NE) — % dokončení
- **Stav modulu**: Počet — Podíl
- **Hotovo**: 
- **Rozpracováno**: 
- **K ověření**: 
- **Čeká na opravu**: 
- **Blokováno**: 
- **Migrace (023–038)**: Počet — Poznámka
- **Synchronizováno v main**: Končí na 023
- **Mimo main (024–037)**: Nutné sloučit do main
- **Untracked lokální WIP**: 038_document_signatures.sql
- **Legacy duplikáty (manual/)**: Nespouštět (přečíslováno na 030–034)

---

## 2. Kompletní mapa modulů (M01–M21)

| ID | Modul | Kategorie | Priorita | Backend API / Routes | Frontend (PWA / APK) | Migrace SQL | Větev / Commit | Stav | Hotovo | Známé dluhy / Poznámky |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| M01 | Auth, RBAC & Multi-tenancy | Core / Security | P0 | /api/auth/*, requireCapability, companyId scope | PWA + APK (fail-closed RBAC) | 001–022, 031 | main + backup | Hotovo | ANO | 5 rolí (SUPERADMIN..MONTER), ověřovat hasOwnProperty. |
| M02 | Projekty, GPS Geofence & Docházka | Provoz | P1 | /api/projects/*, /api/attendance/* | ProjectsPage.jsx, APK GPS | 024_project_shift_break_policy.sql | backup (5af6254) | Hotovo | ANO | Pauzy směn + geofence párování pro fakturaci. |
| M03 | Plány (PDF / DXF / IMG) | Engineering | P1 | /api/plans/* | PdfPlanCanvas.jsx, PlansPage | 023_project_plans.sql | main + backup (b25dc35) | Hotovo | ANO | pdfjs v6 + fallback + stabilizace workeru (797701d). |
| M04 | 2D-to-3D BIM / IFC Viewer & BOM | Engineering | P1 | /api/ifc/*, takeoff BOM | plan2dTo3d.js, IFC viewer | 030_ifc_bim_takeoff.sql, 031_permissions_ifc.sql | backup (18250bc, b25dc35) | Hotovo | ANO | Mimo main! Nutné sloučit migrace 030–031. |
| M05 | VZT Výpočty (engineering-core) | Engineering | P0 | packages/engineering-core (sdílený balík) | PWA VZT kalkulátor + APK parita | — | backup (69e833e, 2d096c9) | Hotovo | ANO | Jediný zdroj pravdy pro průřezy, dh, Colebrook-White, etážky. |
| M06 | VZT 3D Konfigurátor, Kolize & Výrobní příkazy | Engineering | P1 | /api/vzt/*, 1-Click production order | Vzt3DViewer, Collision3DViewer | 028_collision_scene_metadata.sql, 035_vzt_production_orders.sql | backup (a708e99, 3a4da6a) | Hotovo | ANO | 1-Click výrobní příkaz & rezervace ze 3D BOM. |
| M07 | Sklad, QR/NFC & Katalog materiálů | Sklad / Logistika | P1 | /api/warehouse/*, rezervace | Sklad & VZT katalog picker | 025_purchase_order_partial_receipts.sql, 035 | backup (3a4da6a) | Čeká na opravu | NE | Odpojený katalog materiálů — zkontrolovat napojení UI na skladové položky. |
| M08 | Distribuce & Objednávky (PO) | Sklad / Logistika | P1 | /api/distribution/*, partial receipts | PoTab.test.jsx, DistributionPage | 025_purchase_order_partial_receipts.sql | backup (51e1318) | Hotovo | ANO | Obnovený navigační panel, testy PoTab OK. |
| M09 | Podpisy — Interní zachycení & Žádosti | Dokumenty / Legal | P0 | /api/signatures/requests, /:id/sign, /internal/captures | SignaturesPage.jsx, SignaturePadBox.jsx, APK | 026_internal_signature_capture.sql, 038 (untracked!) | 44b1e46 + lokální WIP | Rozpracováno | NE | 038_document_signatures.sql + signature.js jsou lokálně untracked; ověřit UUID validaci a Idempotency-Key. |
| M10 | Digitální protokoly EN 12237 (SHA-256) | Dokumenty / Legal | P1 | /api/protocols/*, protocol-builder.js | DigitalProtocolsPanel.jsx | 036_digital_protocols.sql | 44b1e46 + lokální WIP | Rozpracováno | NE | Lokální necommitnuté změny v protocols.routes.js, protocol-builder.js, DigitalProtocolsPanel.jsx. |
| M11 | Stavební deník & Offline CZ-DE hlasový parser | Provoz | P1 | /api/logs/*, bilingual Bautagebuch | PWA + APK offline deník | 029_complete_modules_and_sync.sql | backup (463ec17, 448ef69) | Hotovo | ANO | Mimo main! Migrace 029 nutná před nasazením. |
| M12 | Finance, Live Marže, ISDOC 6.0.2 & Pohoda XML | Finance | P1 | /api/invoices/*, /api/finance/* | InvoicesPage.jsx, FinanceExtrasPanel.jsx | 029_complete_modules_and_sync.sql | backup (ff9d874, e909380) + WIP | Rozpracováno | NE | Lokální necommitnuté změny v invoices.repo/service.js a InvoicesPage.jsx. |
| M13 | Klientský portál (Read-only tokeny) | Finance / Klient | P2 | /api/portal/* | FinanceExtrasPanel (sdílení) | 037_client_portal_tokens.sql | backup (ff9d874, 12c0fe8) | K ověření | NE | Migrace 037 obalena transakcí v 12c0fe8; otestovat expiraci tokenů. |
| M14 | AI Asistent, Odhad (Estimation) & AutoDetect | AI / Inovace | P1 | /api/ai/*, per-tenant AI quota | AssistantPage, ProjectAssistantPage, AutoDetectPage | 032_ai_estimation.sql | backup (ac63251) + WIP | Rozpracováno | NE | Lokální WIP v troubleshooting.repo/service.js a ProjectAssistantPage.jsx. |
| M15 | Exporty & Importy (CSV, Sklad) | Data | P2 | /api/exports/* (auth download) | inventory-csv-ui.test.jsx | 027_import_export_execution.sql | backup | Hotovo | ANO | UI testy 3/3 OK, stahování jen pro uložené CSV. |
| M16 | Veřejné API v1 & MCP Integrace | Integrace | P2 | /api/v1/*, MCP server endpointy | — (API / agenti) | 033_api_v1_mcp.sql | backup (69e833e) | K ověření | NE | Mimo main; ověřit API key auth a rate-limit. |
| M17 | Workflow & Notifikace | Provoz | P2 | /api/notifications/*, triggers | NotificationCenter.jsx | 034_workflow_notifications.sql | backup (69e833e) | K ověření | NE | Mimo main; propojit s podpisy a protokoly. |
| M18 | Licence, Platform Admin & AI kvóty | Core / SaaS | P1 | /api/licensing/*, /api/platform/* | LicensingPage.jsx, PlatformAdminPage.jsx | 029_complete_modules_and_sync.sql | backup (51e1318, ac63251) | Hotovo | ANO | Warning: INEFFECTIVE_DYNAMIC_IMPORT na src/api/client.js. |
| M19 | UI / Tailwind CSS v4 & Navigace PWA | Frontend / UX | P1 | — | App.jsx, Vite 8 + @tailwindcss/vite | — | backup + lokální WIP | Čeká na opravu | NE | Velký bundle (1.1 MB index.js), Tailwind build warningy, lokální WIP v App.jsx. |
| M20 | Mobilní APK (Capacitor Android v1.2.0) | Mobile | P0 | LOCKED_API_URL = https://api.zoom-pro.app | apps/mobile (React + Capacitor) | — | main (#130) vs backup (2d096c9) | Blokováno | NE | Merge konflikt v apps/mobile/package.json & package-lock.json po Dependabotu #130. |
| M21 | Docker, Cloudflare Tunnel & Zálohy | Infra / Ops | P1 | Port 5000 (/ready), Frontend :80 | PWA auto-update + watchdog | — | backup (1d7371b, 0eeefe0) | Hotovo | ANO | Frontend :80 a Backend :5000/ready OK; ohlídat E: drive a .env.prod.example. |

---

## 3. Inventář SQL migrací (023–038)

| Číslo | Soubor SQL | Modul / Účel | V origin/main? | V 44b1e46? | Stav integrace | Poznámka / Akce |
| --- | --- | --- | --- | --- | --- | --- |
| 023 | 023_project_plans.sql | Plány projektů (PDF/DXF/IMG) | ANO | ANO | Synchronizováno | Poslední migrace na origin/main. |
| 024 | 024_project_shift_break_policy.sql | Pravidla směn a přestávek | NE | ANO | Mimo main | Sloučit do main přes integration/main-sync. |
| 025 | 025_purchase_order_partial_receipts.sql | Částečné příjmy objednávek (PO) | NE | ANO | Mimo main | Sloučit do main. |
| 026 | 026_internal_signature_capture.sql | Interní zachycení podpisu (PWA/APK) | NE | ANO | Mimo main | Základ pro POST /api/signatures/internal/captures. |
| 027 | 027_import_export_execution.sql | Importy & Exporty (CSV) | NE | ANO | Mimo main | Sloučit do main. |
| 028 | 028_collision_scene_metadata.sql | 3D kolize — metadata scény | NE | ANO | Mimo main | Sloučit do main. |
| 029 | 029_complete_modules_and_sync.sql | Kompletní moduly & synchronizace | NE | ANO | Mimo main | Konsolidováno v 69e833e. |
| 030 | 030_ifc_bim_takeoff.sql | IFC / BIM 3D takeoff & BOM | NE | ANO | Mimo main | Nahrazuje starší manual/024_ifc_bim_takeoff.sql. |
| 031 | 031_permissions_ifc.sql | RBAC oprávnění pro IFC | NE | ANO | Mimo main | Nahrazuje manual/025_permissions_ifc.sql. |
| 032 | 032_ai_estimation.sql | AI odhady a kvóty | NE | ANO | Mimo main | Nahrazuje manual/026_ai_estimation.sql. |
| 033 | 033_api_v1_mcp.sql | Veřejné API v1 & MCP | NE | ANO | Mimo main | Nahrazuje manual/027_api_v1_mcp.sql. |
| 034 | 034_workflow_notifications.sql | Workflow a notifikace | NE | ANO | Mimo main | Nahrazuje manual/028_workflow_notifications.sql. |
| 035 | 035_vzt_production_orders.sql | VZT výrobní příkazy z 3D BOM | NE | ANO | Mimo main | Obaleno transakcí + updated_at trigger (12c0fe8). |
| 036 | 036_digital_protocols.sql | Digitální protokoly EN 12237 (SHA-256) | NE | ANO | Mimo main | Obaleno transakcí + updated_at trigger (12c0fe8). |
| 037 | 037_client_portal_tokens.sql | Klientský portál (read-only tokeny) | NE | ANO | Mimo main | Obaleno transakcí + updated_at trigger (12c0fe8). |
| 038 | 038_document_signatures.sql | Podpisy dokumentů (nové) | NE | NE | Untracked WIP | POZOR: Nepřidávat do merge commitu! Commitnout až po kontrole zvlášť. |
| manual | manual/024..028_*.sql (5 souborů) | Starší ruční migrace před přečíslováním | NE | ANO | Legacy duplikát | Přečíslováno do 030–034; nespouštět duplicitně! |

---

## 4. Integrační a synchronizační checklist

| Krok | Akce | Soubory / Rozsah | Riziko | Hotovo | Poznámka |
| --- | --- | --- | --- | --- | --- |
| 1 | Zálohovat 12 necommitnutých WIP souborů + 3 untracked | invoices, troubleshooting, protocols, App.jsx, 038_document_signatures.sql, signature.js | Vysoké | NE | Nemíchat rozdělanou práci do merge commitu! Použít git stash nebo patch. |
| 2 | Vyřešit 4 konflikty v package.json / package-lock.json | package.json, package-lock.json, apps/mobile/package.json, apps/mobile/package-lock.json | Střední | NE | Ponechat funkční balíky z 44b1e46 + bezpečné Dependabot #130 bumps, pak přegenerovat lockfile přes npm install. |
| 3 | Ponechat security fix #131 z origin/main | .github/workflows/lockfile-audit-fix.yml | Nízké | ANO | Už se sloučilo čistě automaticky. |
| 4 | Dokončit merge commit na integration/main-sync | git commit -m 'merge: sync origin/main (#130, #131) into 44b1e46' | Nízké | NE | Vytvoří čistý jediný zdroj pravdy před aktualizací main. |
| 5 | Spustit testy všech 4 balíků | engineering-core, backend, frontend (72 testů), mobile (node:test) | Střední | NE | Povinné před pushem do main (viz Master Plan). |
| 6 | Fast-forward main & backup/verze-a-local + push | git checkout main && git merge --ff-only integration/main-sync && git push | Střední | NE | Odstraní rozpad na 3 verze — všichni agenti uvidí stejný main. |
| 7 | Vrátit WIP změny (038 + protokoly + faktury) do samostatné feature větve | feat/signatures-038-and-protocols-wip | Nízké | NE | Otestovat a commitnout čistě nad novým main. |
