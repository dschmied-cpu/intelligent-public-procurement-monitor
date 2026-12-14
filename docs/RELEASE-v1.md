# IPPM v1.0 – release checklist

Jediný zdroj pravdy pro rozsah, stav a akceptaci vydání v1.0.
Aktualizovat při každém sloučeném PR. Technické položky jsou HOTOVO po automatickém ověření; dokumentační položky po obsahové kontrole; uživatelské chování na iPhonu potvrzuje uživatel na konci milníku.

## Pevné hranice
- Žádná ztráta uživatelských dat: záloha, migrace a regresní testy před změnou datového modelu.
- Žádné obcházení kvót ani pravidel zdrojů. Hlídač se nespouští bez výslovného souhlasu.
- Feed se publikuje jen po úplné validaci; při chybě zůstává poslední platný feed.
- Produkční Supabase funkce a migrace vyžadují výslovné schválení.
- Nejvýše jeden otevřený PR. Rutinní bezpečné PR slučuji po zeleném CI a produkčním smoke testu.
- Skutečný test iPhone Safari/PWA proběhne na konci každého milníku.

## Stavové značky
- [x] HOTOVO – ověřeno.
- [~] ČÁSTEČNĚ – základ existuje, akceptace není splněna.
- [ ] NEHOTOVO – zbývá implementovat nebo ověřit.
- [>] BLOKOVÁNO – čeká na výslovné schválení nebo externí podmínku.

## Krok 0 – vstupní inventura (3 položky)
- [x] K0-01 Inventura repozitáře a porovnání rozsahu v1.0.
- [x] K0-02 Identifikovat existující funkce, které se nemají duplikovat: schéma v4, oddělené sourceStatus/verificationStatus, ruční ISVZ import, lokální záloha/obnova, ICS export a stav zdrojů.
- [x] K0-03 Založit tento dokument jako jediný zdroj pravdy pro release.

## M0 – úklid (3 položky)
- [x] M0-01 Uzavřít PR #114 bez sloučení s vysvětlením; žádné volání Hlídače ani spotřeba kvóty.
- [x] M0-02 Zmrazit mimo v1.0: ISVZ roční archiv, diagnostiky, benchmarky a NEN XML. Stávající schválené dokumenty ISVZ ponechat beze změn.
- [x] M0-03 Verze aplikace 0.9.x a datum sestavení jsou zobrazeny v Nastavení → O aplikaci; verze 1.0.0 se nastaví až při vydání.

## M1 – stabilní jádro (8 položek)
- [x] M1-01 Přesunout aplikační inline JavaScript do src/app.js bez změny chování.
- [x] M1-02 Přesunout inline CSS do css/ beze změny vzhledu a chování.
- [x] M1-03 Zpřísnit CSP: script-src bez unsafe-inline; style-src bez unsafe-inline, pokud to dovolí implementace.
- [x] M1-04 Nahradit testy regexů nad HTML testy skutečného načtení souborů a chování aplikace.
- [x] M1-05 Zprovoznit režim vzhledu auto podle prefers-color-scheme, včetně změny systémového režimu.
- [x] M1-06 Debounce vyhledávání a memoizace výpočtu skóre s testy správnosti.
- [x] M1-07 Stránkování seznamu zakázek s přístupným ovládáním a zachováním filtrů/řazení; CI, Chromium/WebKit a produkční smoke ověřeny po nasazení.
- [x] M1-08 Zachovat migraci uživatelských dat v4 a samostatné sourceStatus/verificationStatus; regresní testy již existují, při refaktoru musí zůstat zelené.

## M2 – pracovní nástroj (6 položek)
- [x] M2-01 Pipeline: Zajímá mě → Připravuji → Podáno → Vyhráno/Prohráno/Nezájem.
- [x] M2-02 Poznámky a uživatelský checklist u zakázky.
- [x] M2-03 Vysvětlení „Proč X/100“ s rozpisem dílčích faktorů.
- [x] M2-04 Uložené filtry.
- [x] M2-05 Nové a změněné od poslední návštěvy přes firstSeenAt/lastVisitedAt (E2E ověřuje nový záznam, označení jako viděný, změnu zdroje a inbox; Chromium/WebKit CI zelené).
- [x] M2-06 Synchronizace uživatelského stavu po jednotlivých záznamech, včetně zachování ručních úprav, mazacích značek pouze pro uložené filtry a konvergence zařízení; regresní testy, Chromium/WebKit CI, produkční smoke a fyzický test dvou iPhonů potvrzen uživatelem (PR #147).

## M3 – vzhled a ovládání (7 položek)
- [x] M3-01 Sjednotit design tokeny pro světlý/tmavý/automatický režim; automatické testy WCAG AA kontrastu a pokrytí tokenů (PR #142; main CI, Chromium/WebKit a produkční smoke zelené; Pages build i deployment úspěšně dokončeny).
- [x] M3-02 Přehled: nové, urgentní, nejbližší termíny a rozpracované zakázky (PR #134; Node, Chromium/WebKit a produkční smoke zelené).
- [x] M3-03 Detail zakázky jako spodní sheet vhodný pro iPhone (přístupný nativní dialog, bezpečná oblast iOS, E2E Chromium/WebKit).
- [~] M3-04 Automatizované testy ověřují viditelný keyboard focus, pojmenování dialogu, počáteční a návratový focus, Escape, 44px dotykové plochy a programové popisky nastavení/importu; zbývá ruční VoiceOver a fyzické ověření bezpečných oblastí iOS.
- [x] M3-05 Explicitní úvodní načítání, prázdné stavy evidence/archivu, offline banner, bezpečná chyba startu a blokování duplicitního načítání feedů; E2E Chromium/WebKit a produkční smoke test na main `06ca941` prošly.
- [x] M3-06 První spuštění nabízí doporučené nastavení, vlastní výběr 14 krajů a CPV, bezpečné uložení a možnost přeskočení (PR #139; Node, 135 E2E a produkční smoke zelené).
- [~] M3-07 Ikony/PWA: maskovatelná ikona je doplněna a přednačítána; reduced-motion je globálně respektováno (PR #144). Zbývá ověřit iOS instalaci/startovací obrazovku a dokončit případné jemné animace bez pohybu při reduced-motion.

## M4 – data (3 položky)
- [ ] M4-01 ISVZ měsíční feed přes existující proxy; limit nejvýše 3 PR. Při nespolehlivosti zůstává v1.0 jednoklepnutý import a feed se odkládá.
- [~] M4-02 Export ICS z UI existuje a stahuje `ippm-terminy.ics` s celodenními událostmi (`DTSTART;VALUE=DATE`). Soubor `data/deadlines.ics` ani automatický odběr kalendáře v aplikaci neexistují; zbývá ověřit praktický import a chování aktualizací v iPhone Kalendáři.
- [x] M4-03 Přehled stavu zdrojů: přesné stáří ručního ISVZ importu a pozastaveného Hlídače, včetně zastaralých/ neplatných časových údajů; regresní testy, Node, Chromium/WebKit a produkční Smoke po sloučení PR #155 zelené.

## M5 – vydání (5 položek)
- [x] M5-01 README obsahuje českou iPhone-first uživatelskou příručku: první spuštění, denní práce, import, cloud, zálohy, export, offline režim a řešení potíží.
- [x] M5-02 CHANGELOG založen a obsahuje změny v přípravě v1.0; datum vydání zůstává prázdné do uzavření release gate.
- [x] M5-03 axe-core: automatické kontroly WCAG 2.1 A/AA na přehledu, nastavení a importu; bez kritických/závažných nálezů (PR #151; PR CI a main Node/Chromium/WebKit CI zelené).
- [ ] M5-04 Ověřit Lighthouse Performance, Accessibility, Best Practices a SEO (cílově alespoň 90 v dostupných kategoriích); samostatně ověřit PWA instalovatelnost, manifest, service worker, offline režim a zálohu/obnovu na čistém profilu bez ztráty dat.
- [ ] M5-05 Vytvořit tag v1.0.0 a GitHub Release až po splnění checklistu a iPhone akceptaci.

## Zmrazený backlog po v1.0
- ISVZ roční archivy a historické doplňování.
- Rozšířené diagnostiky, benchmarky a NEN XML profily.
- Automatický ISVZ měsíční feed, pokud neprojde limitem tří PR a spolehlivostními testy.
- Hlídač: jakékoli další stránkování, automatizace nebo běh až po obnovení kvóty a výslovném souhlasu.

## Aktuální release gate
- Krok 0: HOTOVO.
- M0: HOTOVO – zelené CI, produkční smoke a potvrzená iPhone Safari/PWA akceptace.
- M1: HOTOVO – zelené CI, Chromium/WebKit, produkční smoke a potvrzená iPhone Safari/PWA akceptace.
- M2: HOTOVO – CI, Chromium/WebKit, produkční smoke a fyzická synchronizace dvou iPhonů potvrzena.
- M3–M5: nehotovo / čeká na zbývající ověření.
- Vydání v1.0.0: ZAKÁZÁNO, dokud nejsou splněny všechny povinné položky a iPhone akceptace.
