# MASTER IMPLEMENTATION PLAN — zoom-pro

**Vytvořeno:** 2026-11-26 · **Větev auditu:** `main` @ `503a3f5` · **Autor:** AI technický vedoucí (read-only audit → plán → P0)

---

## 1. Ověřený stav repozitáře (audit 2026-11-26)

| Oblast | Skutečný stav (ověřeno v kódu) |
|---|---|
| Struktura | Monorepo npm workspaces: `apps/frontend` (React 19, Vite 8, Tailwind 4, three.js), `apps/backend` (Express 5, `pg`, ESM, vitest), `apps/mobile` (Capacitor). Pozůstatky staré struktury v kořenu (`src/`, `schema.prisma`, ad-hoc SQL skripty, `zoom-pro-update-*.sh/zip`). |
| Databáze | **Autoritativní: PostgreSQL** (`pg.Pool` v `apps/backend/src/config/db.js`, `schema.prisma` ~36 modelů, migrace `001–023`). Cloudflare D1 existuje **pouze jako analytický plán** (`docs/CLOUDFLARE-D1-MIGRATION-PLAN.md` — „pouze analýza; žádná databáze nebyla migrována"). Nelze ověřit stav Worker `zoom-pro-api` / D1 `zoom-pro` bez wrangler přístupu. |
| VZT výpočty | **Duplicitní implementace potvrzeny:** `apps/frontend/src/features/vzt/calculations.js` (426 řádků) vs `engine.js` (139 řádků) — dvě různé implementace dimenzování (`calculateDimensionFromFlow` vs `sizeDuctForFlow`) a tlakových ztrát (`calculatePressureDrop` s Swamee–Jain vs `pressureDropSegment` s iteračním Colebrookem). Backend `vzt.service.js` (25 řádků) **přebírá `surfaceArea`, `weight` i spotřební materiál od klienta bez jakékoliv kontroly** — kritická mezera. |
| Testy | 25 testovacích souborů (backend services/repos/middleware, frontend sync+VZT, mobile). VZT testy jsou pouze smoke úrovně (65 řádků). |
| CI/CD | `.github/workflows/`: `ci.yml`, `deploy.yml`, `cloudflare-pages-frontend.yml`, `availability-monitor.yml`, `dependency-audit.yml`, `lockfile-audit-fix.yml`, `signature-provider-safety.yml`. |
| Otevřené PR | **#121** (sync celého backendu + migrace 010–016 + CI, otevřen 2026-11-10, **nemá merge-base s main** — vytvořen z nesouvisející historie; před merge vyžaduje explicitní rozhodnutí vlastníka), #48 (dependabot Capacitor push), #89, #92 (automation tar override). |
| AI | Gemini integrace existuje (`gemini.service.js`, `assistant.service.js`) s validací promptů a allow-listem modelů. Žádná kalkulační AI, žádná historická srovnání. |
| Chybějící moduly | Engineering core (balíček), IFC/BIM import, výkaz výměr (takeoff), API v1, MCP server, workflow engine, notifikační pipeline do mobilu, 3D↔výkaz propojení. |

## 2. Mapa závislostí

```
P0 Engineering Core ──┬──► P1 IFC import ──► P1 Takeoff ──► P2 3D/BIM propojení
                      ├──► P1 AI kalkulace (jádro počítá, AI navrhuje)
                      └──► P1 API v1 ──► P1 MCP server
P2 Workflow engine ◄── API v1 (triggery) ──► P2 Notifikace
P3 UI/UX — průběžně, blokován ničím
Databázové rozhodnutí (PG vs D1) blokuje: API v1, MCP, IFC entity, workflow persistenci
```

## 3. Etapy, prioritizace a akceptační kritéria

### P0 — Engineering Core (probíhá, větev `feature/engineering-core`)
- [x] `packages/engineering-core/` — modules: geometry, units, rounding, validation, materials, standards, duct-sizing, pressure-drop, fittings (component metrics, offset piece), verify (serverová bariéra).
- [x] Referenční testy (kruhové/hranaté potrubí, kolena, přechody, mezikusy, hmotnosti, tlakové ztráty, laminární/turbulentní oblast, zaokrouhlování, převody, hraniční hodnoty, manipulované payloady).
- [x] Backend `vzt.service.js` přepočítává kritické hodnoty serverem (`authoritativeComponentPayload`) — klient přestává být zdrojem pravdy.
- [x] Frontend `calculations.js`/`engine.js` delegují do jádra (veřejné API zachováno — zpětná kompatibilita).
- [ ] CI job spouštějící `packages/engineering-core` testy (dokončit po ověření testů).
- **Akceptace:** 100 % referenčních případů prochází; výpočty deterministické; neplatné vstupy odmítnuty; žádná druhá implementace téhož výpočtu.

### P1 — IFC/BIM import + takeoff
- `web-ifc` v servisní vrstvě; entity IfcModel, IfcModelRevision, IfcElement, IfcPropertySet, TakeoffRun, TakeoffItem, TakeoffMappingRule.
- Rozpoznávání: IfcDuctSegment/Fitting/Accessory, IfcAirTerminal, IfcFlowSegment, IfcDistributionElement (IFC2x3 + IFC4).
- Revizní srovnání (nové/odstraněné/změněné prvky, dopad na kalkulaci), export XLSX/CSV/PDF, dohledatelnost na IFC GUID.
- **Akceptace:** každá položka výkazu dohledatelná na GUID + revizi; opakovaný import reprodukovatelný.

### P1 — AI kalkulační asistent
- Rozšíření stávající Gemini vrstvy (žádný druhý AI systém). Návrhy položek, normohodin, párování na ceník, detekce duplicit, porovnání historie.
- Každý návrh: zdroj, odůvodnění, předpoklady, míra nejistoty. Zápis jen po schválení uživatelem.
- **Akceptace:** AI nikdy nepíše do schválené kalkulace bez schválení; výstupy validované jádrem.

### P1 — Veřejné API v1 + MCP
- `/api/v1` OpenAPI 3.1, API klíče jako hashe, scopes, rate limiting, audit log, idempotency, multi-tenant kontrola na každém endpointu.
- MCP server (Streamable HTTP) se 9 nástroji dle zadání — výhradně přes aplikační služby, nikdy přímo do DB.
- **Blokátor k rozřešení:** konečné rozhodnutí databázové autority (viz §4).

### P2 — Workflow, notifikace, 3D/BIM
- Workflow engine (triggery, podmínky, schválení, idempotence, retry), notifikační pipeline (interní/push/e-mail), propojení `RouteBuilder3D.jsx` s výkazem přes IFC GUID.

### P3 — UI/UX
- Design system, dashboardy, responzivní tabulky, PWA offline, přístupnost. Průběžně, vždy ověřeno mobil + desktop.

## 4. Databázové rozhodnutí (vyžaduje schválení vlastníka)

Skutečnou autoritou je **PostgreSQL**. D1 migrace nebyla nikdy provedena. Doporučení:
1. **Do odvolání zůstává PostgreSQL autoritou** — nesmí existovat dvě pravdy.
2. D1/Cloudflare Workers zvažovat až po samostatném rozhodnutí; exportní skript + ověření konzistence dat předem.
3. Nové entity (IFC, takeoff) modelovat jako PostgreSQL migrace `024+` s bezpečným postupem (záloha → staging → smoke testy).

## 5. Rizika

| Riziko | Míra | Mitigace |
|---|---|---|
| PR #121 nemá merge-base s main | Vysoké | Před jakýmkoliv dalším merge rozhodnout vlastníka: rebase vs. squash-import; jinak hrozí konfliktní duplikace backendu |
| Backend dotrusted klientským hodnotám | Kritické | Řešeno v P0 (serverová verifikace); rozšířit na všechny moduly |
| D1 vs PG nejednoznačnost | Vysoké | §4 — jednoznačná dokumentace autority |
| Kořenové pozůstatky (staré `src/`, SQL skripty, update zip) | Nízké | Postupný úklid v samostatném PR po P0 |
| Instalace závislostí v CI pro nový balíček | Nízké | Balíček bez runtime závislostí; vitest jen devDependency |

## 6. Změny v této etapě (P0)

- **Nové:** `packages/engineering-core/**` (11 modulů + 3 testovací sady + README).
- **Změněné:** `apps/frontend/src/features/vzt/calculations.js` (delegace do jádra), `apps/backend/src/services/vzt.service.js` (serverová verifikace), `package.json` (workspaces `packages/*`).
- **Beze změny:** databázové schéma, žádné migrace — P0 je čistě kódová etapa.

## 7. Následující kroky

1. Vlastník: schválit merge PR P0 a rozhodnout o PR #121 (rebase strategie).
2. CI: přidat test job pro `packages/engineering-core`.
3. Zahájit P1: IFC import spike (web-ifc na Node vs browser) + DB návrh entit.
