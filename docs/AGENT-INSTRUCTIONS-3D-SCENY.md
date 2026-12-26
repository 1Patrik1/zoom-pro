# AGENT INSTRUCTIONS — Dokončení a doladění modulu 3D scény (do 100 % profesionality)

> **Pro koho:** autonomní kódovací agent (Copilot / Gemini / Jiný) pracující v repozitáři `E:\projects\zoom-pro`.
> **Stav začátku:** modul `apps/frontend/src/features/scenes3d/Scenes3DPage.jsx` existuje, je zapojený do navigace a routing, produkční build prošel (`2255 modules, built in 30s`), testy `36/36` procházejí.
> **Cíl:** dotáhnout sjednocení 3D do bezchybného, profesionálního stavu podle akceptačních kritérií níže.

---

## 1. KONTEXT — co už je hotové (neměň, jen respektuj)

| Oblast | Stav | Kde |
|---|---|---|
| Katalog tvarovek | 78 rodin / 962 variant / 338 s 3D presetem, kategorie `fastener` (spojovací materiál) | `apps/frontend/src/features/vzt/fittingCatalog.js` |
| Extrakce anotací z DXF | rozměry potrubí, výšky montáže (VLH/osa/mont), strop, podlaží, sloupy/stěny (CIRCLE + uzavřené polyčáry, vyloučení z trasy) | `apps/frontend/src/features/ifc/planAnnotations.js` |
| OCR pipeline (PDF/IMAGE) | tesseract.js z CDN, líné načtení, mapování px→metráž, sdílená klasifikace s DXF | `apps/frontend/src/features/ifc/plan2dTo3d.js` → `extractAnnotationsViaOcr`, `mapOcrLinesToPlanHits` |
| Stavební struktura ve 3D | disciplína `STRUKTURA`, poloprůhlednost, filtr disciplín | `apps/frontend/src/features/ifc/Ifc3DViewer.jsx` |
| Sjednocené 3D | rozbalovací menu se 3 scénami (VZT trasa / BIM-IFC / Kolize), lazy načtení | `apps/frontend/src/features/scenes3d/Scenes3DPage.jsx` |
| Navigace | `scenes-3d` v `nav.config.js`, `case 'scenes-3d'` v `App.jsx`, staré `ifc-bim`/`kolize` vyňaty | `apps/frontend/src/config/nav.config.js`, `apps/frontend/src/App.jsx` |
| Kalkulačka | 3D záložka → banner s přesměrováním; výpočty a `SystemVisualizer` zůstávají | `apps/frontend/src/features/vzt/VztCalculatorPage.jsx` |

**Neměnná pravidla (porušení = regrese):**
- `storageKey` tras = `zoompro:engineering-plan:<companyId>` — Nikdy nezměň, uložené trasy uživatelů.
- Pinované počty v `fittingCatalog.test.js` (78/962/338, segmenty 25/125/82) se mění POUZE současně s katalogem.
- ID rodin katalogu jsou stabilní — nikdy nederivuj z labelů ani indexů.
- OCR je volitelné vylepšení: při selhání (offline, špatný sken) musí 2D→3D vždy projít starým chováním.

---

## 2. ÚKOLY — seřazené podle priority

### P0 — mrtvé odkazy a hygiena (dnes, tvrdé chyby UX)
1. **`src/features/plans/PlanViewerPage.jsx:120`** — `onNavigateTab('ifc-bim')` → změň na `'scenes-3d'`.
2. **`src/pages/DashboardPage.jsx:362`** — `onNavigateTab('kolize')` → změň na `'scenes-3d'`.
3. Projdi celé `src/` na další výskyty řetězců `'ifc-bim'` a `'kolize'` v `onNavigateTab(...)` / URL `?tab=` — oprav VŠECHNY. (grep: `grep -rn "ifc-bim\|'kolize'" apps/frontend/src`)
4. **`src/features/vzt/RouteBuilder3DFix.jsx`** — neurčený leftover. Ověř, že na něj nikdo neodkazuje (grep importů). Pokud ne: přesuň do `misc-legacy/` (repo ho archivuje), nemazat bez potvrzení vlastníka.
5. Zkontroluj `onNavigateTab` volání ve `VztCalculatorPage` — banner i ostatní taby musí fungovat i po odstranění 3D záložky (aktivní tab 3D nesmí zůstat uložený v localStorage stavu, pokud ho kalkulačka drží).

### P1 — profesionální doladění modulu 3D scény
6. **Přístupnost:** `select` menu má label i `aria` — ověř fokus, klávesovou obsluhu (šipky, Enter) a `:focus-visible` styl; `<Suspense>` fallback musí mít `role="status"`.
7. **Paměť 3D:** při přepnutí scény odmontuj WebGL scény (dispose geometrií a materiálů) — přepínání VZT↔BIM↔Kolize nesmí unikat kontexty (limit ~16 WebGL kontextů v Chromu).
8. **Stav scény:** vybraná scéna se má uchovat v `sessionStorage` (klíč `zoompro:scenes3d:selected`) — návrat do modulu otevře poslední scénu.
9. **Výkon lazy:** `IfcPage` a `CollisionsPage` mají vlastní těžké dependency — ověř, že Vite build je dělí do separátních chunků (nemusíš konfigurovat, jen ověř velikosti chunků v build logu; hláška >500 kB je signál k akci).
10. **Responzivita:** menu i karta scény pod 640 px — selektor přes celou šířku, tagy zalomitelné; otestuj 375 px viewport.

### P2 — funkční propojení (hodnota, ne jen kosmetika)
11. **Kolize ↔ struktura:** elementy `STRUKTURA` (sloupy/stěny z výkresu) nabídni jako kandidáty kolizí — vytvoř v `apps/backend/src/services/collisions.service.js` funkci `checkStructureCollisions(elements, structure)` (AABB překryv trasy se sloupy/stěnami; tolerance = polovina profilu) a vystav přes `collisions.routes.js` jako `POST /api/collisions/check-structure`. UI: tlačítko „Zkontrolovat kolize se strukturou“ v BIM scéně.
12. **Spojovací materiál do BOM:** v `routeBom.js` přidej volitelný výpočet šroubových sad a těsnění podle počtu přírubových spojů (každý segment končí spojem; `estimateFasteners` už je v `packages/engineering-core`). Počet spojů = počet segmentů + 1; řádky BOM označ `kind: 'fastener'`.
13. **Kalibrace OCR:** panel `zoom-pro-2d3d-panel.html` umí dvoubodovou kalibraci měřítka — přenes princip do aplikace: po 2D→3D převodu PDF/IMAGE umožní uživateli zadat „reálná délka úseku A–B“ a přepočti `widthM/depthM` podkladu (ulož do planInfo jako `calibratedPxPerM`).

### P3 — kvalita a udržitelnost
14. **Testy k novému modulu:** `apps/frontend/src/features/scenes3d/Scenes3DPage.test.jsx` — renders 3 options, switching renders lazy scene (mockuj importy), banner v kalkulačce volá `onNavigateTab('scenes-3d')`.
15. **Testy P0 oprav:** assert `PlanViewerPage` i `DashboardPage` navigují na `scenes-3d` (ne `ifc-bim`/`kolize`).
16. **OCR čeština:** tesseract spouštěj s `eng`, ale přidej volbu `ces` (pokud balíček jazykových dat stáhne); prahy confidence přesuň do konstanty `OCR_MIN_CONFIDENCE` v `plan2dTo3d.js`.
17. **Dokumentace:** aktualizuj `manual/` (nová kapitola „3D scény“), `README.md` (struktura modulů), `copilot-instructions.md` + `GEMINI.md` (zmínka o neměnných pravidlech ze sekce 1).
18. **DB/permisoidní vrstva:** ověř v `0031_permissions_ifc.sql` a `apps/backend/src/repositories/permissions.repo.js`, že role pro `ifc-bim` a `kolize` mapují na `scenes-3d`; pokud perms systém pracuje s tab id, přidej migraci `038_scenes3d_permissions.sql` (copy oprávnění, ne fputs).

---

## 3. AKCEPTAČNÍ KRITÉRIA (agent musí vše ověřit před hlášením „hotovo“)

```bash
cd E:\projects\zoom-pro\apps\frontend
npx vitest run src/features/vzt/__tests__ src/features/ifc src/features/plans/plan2dTo3d.test.js
node node_modules/vite/bin/vite.js build        # musí projít, 0 chyb
grep -rn "ifc-bim\|'kolize'" src --include="*.jsx" --include="*.js"   # OČEKÁVANÝ VÝSLEDEK: 0 zásahů v onNavigateTab/URL
```

- [ ] Všechny existující testy procházejí + nové testy P0/P3.
- [ ] Build prochází bez varování o chybějících modulech.
- [ ] Žádný kód neodkazuje na smazané taby.
- [ ] `storageKey` tras beze změny (grep potvrdí).
- [ ] Manuál a README popisují nový modul.

## 4. STYL PRÁCE AGENTA

- **Jeden úkol = jeden commit** (konvence repo: `feat:`, `fix:`, `chore:` + CZ popis).
- Před každou úpravou si přečti cílový soubor — repo používá CRLF; nespouštěj sed-style nahrazení přes bash bez ohledu na line endings (opakovaně selhaly).
- Testy se špendlíky (pinned counts) měj vždy ve stejné změně jako kód, který je mění.
- Pokud zjistíš rozpor mezi tímto dokumentem a realitou repozitáře, realita vyhrává — dolož rozpor do commit message.
- Nikdy nemazat data/migrace — jen přidávat nové.
