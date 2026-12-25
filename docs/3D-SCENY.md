# Modul 3D scény

Jednotný vstupní modul pro všechny 3D pohledy aplikace **Zoom Pro** (`apps/frontend/src/features/scenes3d/Scenes3DPage.jsx`, route id `scenes-3d`). Nahrazuje dřívější oddělené záložky `ifc-bim`, `kolize` a samostatnou 3D záložku v kalkulačce.

## Přepínatelné scény

Výběr probíhá přes jedno přístupné rozbalovací menu (`#scene-select`) s uložením poslední zvolené scény do `sessionStorage` (`zoompro:scenes3d:selected`). Scény se načítají líně do samostatných JS chunků a při přepnutí uvolňují WebGL geometrie, materiály, textury i kontext.

1. **VZT trasa a kusovník (`vzt`)** — 3D editor tras (`RouteBuilder3D`), katalog tvarovek (78 rodin / 962 variant / 338 s 3D presetem, včetně kategorie `fastener`) a kusovník BOM s volitelným výpočtem spojovacího materiálu a těsnění přes `packages/engineering-core` (`estimateFasteners`, počet spojů = počet segmentů + 1).
2. **3D BIM / IFC — výkresy → 3D (`bim`)** — převod 2D výkresů (DXF vektorově, PDF/obrázky s volitelným OCR přes tesseract.js včetně podpory `ces` s fallbackem na `eng`), zobrazení stavební struktury (`STRUKTURA`), dvoubodová kalibrace měřítka A–B (`calibratedPxPerM`) a detekce kolizí tras se sloupy/stěnami přes `POST /api/collisions/check-structure`.
3. **Kolize a QR štítky (`kolize`)** — registr kolizí s 3D lokalizací (`Collision3DViewer`) a tiskem QR štítků.

## Neměnná pravidla (ochrana proti regresím)

- `storageKey` uložených tras je vždy `zoompro:engineering-plan:<companyId>` — neměnit, zajišťuje zpětnou kompatibilitu dat z Kalkulačky.
- Pinované počty v `apps/frontend/src/features/vzt/__tests__/fittingCatalog.test.js` (78/962/338, segmenty 25/125/82) se mění pouze společně s katalogem.
- ID rodin katalogu jsou stabilní — nikdy se nederivují z popisků ani indexů.
- OCR pipeline (`OCR_MIN_CONFIDENCE = 40`) je volitelné vylepšení: při výpadku CDN nebo nekvalitním skenu musí 2D→3D převod vždy proběhnout fallbackem ze značek a výchozího profilu.
