# Zoom Pro: daň z příjmů a GPS docházka

## Daň z příjmů v modulu Faktury

Na webu otevři **Faktury**, v mobilní aplikaci **Více → Můj výkaz** a rozbal **Daň z příjmů ČR · roční odhad 2026**. Výpočet běží průběžně přímo na zařízení. Zadané údaje se neukládají, nesynchronizují a nemění fakturované částky.

- **OSVČ:** skutečné výdaje nebo výdaje procentem z příjmů podle příslušných kategorií (80/60/40/30 %, se samostatnými stropy). Základ po odpočtech se zaokrouhluje dolů na stovky; sazba 23 % se použije jen na část nad 1 762 812 Kč. Základní roční sleva činí 30 840 Kč. Vstup „ostatní kladný dílčí základ“ už musí zohledňovat případné oprávněné zápočty ztrát; kalkulačka proti zaměstnání automaticky ztrátu nepoužije.
- **s.r.o.:** vychází z ročního účetního výsledku před zdaněním, upraveného ruční korekcí a uznatelnými odpočty. Základ se zaokrouhluje dolů na tisíce a použije se běžná sazba 21 %.
- **Přehled faktur na webu** vychází jen z dokladů dostupných načtenému účtu, vystavených v roce 2026 v CZK, a sčítá částky bez DPH. Zahrnuje také neuhrazené vystavené doklady. Je to volitelný návrh hodnoty, nikoli účetní výsledek ani evidence přijatých úhrad. Mobilní výkazy montérů se automaticky nepřebírají.
- Kalkulačka neřeší paušální daň, pojištění, DPH, dividendy, daňový bonus ani přeshraniční režimy; neověřuje nárok na zadané odpočty či slevy. Výsledek je orientační podklad, nikoli daňové přiznání.

Podklady: [zákon o daních z příjmů](https://e-sbirka.gov.cz/sb/1992/586), [Finanční správa – OSVČ](https://financnisprava.gov.cz/cs/dane/dane/dan-z-prijmu/fyzicke-osoby/podnikatel-osvc), [Finanční správa – právnické osoby](https://financnisprava.gov.cz/cs/dane/dane/dan-z-prijmu/pravnicke-osoby/obecne-informace), [hranice vyšší sazby pro 2026](https://www.ey.com/cs_cz/technical/tax/tax-alerts/2025/10/nova-vyse-prumerne-mzdy-pro-rok-2026).

## GPS docházka projektu

U projektu nastav poloměr **0 až 1 000 metrů**. Hodnota **0 m vypíná automatické GPS zápisy pro daný projekt**; pokud je u ručního zápisu vyžadována GPS kontrola, projde jen přesná shoda souřadnic. Kladný poloměr se nepoužívá jako dodatečná tolerance k již nastavenému okruhu. Podrobnosti: [nastavení a testy GPS](project-gps-radius.md).
