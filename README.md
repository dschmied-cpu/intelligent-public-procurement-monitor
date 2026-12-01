# Intelligent Public Procurement Monitor (IPPM)

Česká, mobilně orientovaná PWA pro lokální evidenci a vyhodnocování veřejných zakázek se zaměřením na sečení, údržbu zeleně, silniční vegetaci, arboristiku a péči o krajinu.

## Co aplikace umí
- Jednosouborové uživatelské rozhraní v `index.html`, bez frameworků a CDN.
- Lokální databáze IndexedDB s fallbackem do localStorage; volitelná cloudová synchronizace vlastního pracovního prostoru přes Supabase.
- Ruční zadávání, editace, označení jako viděné, archivace, samostatný přehled archivu a obnovení zakázky z archivu.
- Import JSON, CSV, XML a strukturovaného textu s náhledem před uložením.
- Import ISVZ ZIP archivu streamovaně přes Web Worker, po dávkách; limit 512 MB pro ZIP a 1 GB pro rozbalený JSON. Ověřené mapování schématu 2.10.2: kořenové `data[]` → `verejna_zakazka` → `casti_verejne_zakazky` / `zadavaci_postup_pro_cast`. Importují se pouze části s CPV prefixy 7730, 7731, 7734 a 7721; identita části se zachovává podle `identifikator_NIPEZ`. ZIP64 a šifrované archivy nejsou podporovány.
- Deduplikace podle názvu, zadavatele a termínu.
- Relevance 0–100 podle CPV, klíčových a vylučujících slov, hodnoty a termínu; samostatná jistota vyplněnosti dat.
- Přehled termínů, urgentní zakázky, vyhledávání a řazení.
- Export JSON, CSV, ICS a tisk do PDF. CSV používá UTF-8 BOM, české názvy sloupců, středník a normalizaci mezer; zachovává zdrojovou hodnotu, měnu, oba typy lhůt a identifikátor ISVZ. Tisk vytváří samostatný dokument pouze se zakázkami.
- Profesionálně přepracované responzivní rozhraní pro mobilní i desktopové zobrazení.
- Demo data jsou vždy výslovně označena a lze je samostatně odstranit.
- Nastavení CPV, klíčových slov, hodnoty, krajů a vzhledu.
- Offline shell přes service worker a manifest; instalace PWA vyžaduje HTTPS.
- Autotest základních logických funkcí v UI.

## Spuštění
Otevřete `index.html` lokálně pro základní vyzkoušení. Pro trvalé úložiště, service worker a instalaci na iPhone publikujte repozitář přes GitHub Pages nebo jiný HTTPS hosting. Na iPhonu otevřete HTTPS adresu v Safari → Sdílet → Přidat na plochu.

## Data a soukromí
Zakázky a nastavení se primárně ukládají lokálně v IndexedDB (s fallbackem do localStorage). Volitelná cloudová synchronizace pracovního prostoru používá Supabase Auth a tabulku chráněnou Row Level Security; každý přihlášený uživatel smí číst a měnit pouze vlastní řádek. Veřejná aplikace obsahuje pouze publishable klíč, nikdy `service_role` ani tajný API token. Přístupové a obnovovací tokeny přihlášené relace jsou uloženy v lokálním úložišti prohlížeče; synchronizaci proto nezapínejte na sdíleném zařízení a po použití se odhlaste. JSON záloha může obsahovat obchodní informace, proto ji bezpečně uchovávejte. Cloudová synchronizace je volitelná a její skutečné přihlášení i přenos mezi dvěma fyzickými zařízeními je nutné ověřit s vlastním účtem.

## Zdroje a limity
- Hlídač státu: volitelný doplňkový zdroj přes serverový MCP klient. Bezplatný tarif uvádí 50 požadavků na API veřejných zakázek; po vyčerpání kvóty se na něj aplikace nespoléhá. Token zůstává pouze v GitHub Actions secret. Dokumentace: https://mcp.api.hlidacstatu.cz/doc; ceník: https://www.hlidacstatu.cz/cenik.
- NEN: automatizované dotazy do frontendového API nejsou povolenou cestou pro strojový sběr. NIPEZ výslovně určuje pro strojové zpracování XML rozhraní profilu zadavatele a otevřená data ISVZ: https://isvz.nipez.cz/opendata. Automatizovaný scraping UI/API může vést k blokaci. Viz https://podpora.nipez.cz/cs/pravidla-pouziti-sluzeb-nipez/latest/pravidla-pro-pouzivani-api-systemu-nipez.
- Bezplatným automatickým zdrojem je TED (oficiální Search API v3 bez API klíče, denní aktualizace). Česká Open Data ISVZ jsou oficiálním národním zdrojem od února 2024 a pokrývají data z Věstníku, NEN, Tender areny a TENDERMARKETu; publikují se měsíčně jako JSON v ZIP a lze je importovat v aplikaci. Automatické stažení ISVZ z GitHub-hosted runneru je vypnuté kvůli opakovanému HTTPS timeoutu hostitele NIPEZ. V části Import dat lze jedním stisknutím stáhnout a přímo importovat očekávaný poslední měsíční ZIP přes veřejnou Supabase Edge Function `isvz-archive`, která streamuje původní soubor z oficiálního hostitele. Alternativně lze ZIP stáhnout do Souborů nebo otevřít oficiální portál. Automatické plánované stahování a import bez zásahu uživatele zatím aktivní nejsou. Hlídač státu je pouze volitelný doplněk s omezenou bezplatnou kvótou; jeho automatický plán je pozastaven. NEN se automaticky nescrapuje.
- Skóre relevance je pomocné třídění, nikoli právní nebo zadávací posouzení. Termíny, stav řízení, CPV a hodnoty vždy ověřte v původním profilu zadavatele.

## Testy a CI
- `npm test` spouští Node.js smoke testy.
- `npm run test:e2e` spouští Playwright testy v Chromium a WebKit v desktopové i mobilní emulaci iPhonu.
- GitHub Actions instaluje oba browser enginy a spouští oba testovací kroky při push a pull requestu.
- E2E scénáře kontrolují náhled importu JSON, CSV, XML, HTML a strukturovaného textu a odmítnutí XML s DTD/ENTITY.
- Production Smoke po nasazení ověřuje publikovanou GitHub Pages aplikaci a veřejné JSON feedy. Reálné iOS Safari, VoiceOver a přihlášení/synchronizace mezi dvěma fyzickými zařízeními vyžadují samostatné ověření; emulace iPhonu v Playwright WebKit není skutečné iOS Safari.

## Nasazení GitHub Pages
V repozitáři otevřete Settings → Pages → Build and deployment → Deploy from a branch → `main` → `/ (root)` → Save. Po publikaci otestujte HTTPS URL na iPhonu. Pro nasazení z PR nejprve zkontrolujte CI a změny.


## Oficiální pravidla zdrojů
- NIPEZ určuje pro strojové zpracování XML rozhraní profilu zadavatele a otevřená data ISVZ. Je nutné respektovat limity a podmínky provozovatele; nepovolený automatizovaný přístup k NEN může vést k blokaci.
- Hlídač státu poskytuje API s kvótami a licenčními podmínkami. Komerční licence a vyšší limity mohou být zpoplatněny.
- Tato verze proto neprovádí skryté scrapování ani neodesílá API tokeny z klientské aplikace. Integrace vyžaduje ověření právního titulu, API kontraktu, autentizace, limitů a vhodné serverové architektury.


## Volitelný doplňkový zdroj: Hlídač státu
- GitHub Actions workflow `.github/workflows/hlidac-live-monitoring.yml` je pouze ruční; automatický plán je vypnutý, protože bezplatná kvóta API veřejných zakázek byla vyčerpána. Bezplatný ceník uvádí 50 požadavků. Aplikace na tomto zdroji není závislá a zachovává poslední platný feed.
- Tajný klíč je čten pouze z GitHub Actions secret `HLIDAC_STATU_API_TOKEN`; nikdy se neposílá do prohlížeče ani neukládá do repozitáře.
- Ruční běh má bezpečný výchozí limit 1 stránka; po kontrole dostupné API kvóty jej lze výslovně zvýšit na 2, 3, 5 nebo 10 stránek. Každý požadavek spotřebovává kvótu účtu. Ruční spuštění má smysl pouze po obnovení kvóty.
- Výstup se publikuje do `data/live-tenders.json` a workflow jej commitne do `main`, pouze pokud se obsah změnil. GitHub Pages pak publikuje aktualizovaný feed.
- V PWA otevřete Import → Živé zakázky → Načíst živé zakázky. Načtení je výslovné; existující lokální evidence se nepřepisuje a stav „viděno/archivováno“ se zachovává.
- Záznam bez ověřitelného `source_Url` se nezveřejní. U každé zakázky musí zůstat odkaz na původní zdroj. Licence je CC BY 4.0, pokud konkrétní záznam nestanoví jinak.
- Po načtení živého feedu aplikace zobrazí datovou kvalitu jednotlivých polí: ověřené/chybějící termíny, dostupnost ceny a lokality. Chybějící údaje se nedoplňují odhadem a záznamy bez ceny či lokality zůstávají dohledatelné přes původní zdroj.
- Rozsah jednoho běhu: nejvýše 10 stránek (500 výsledků). Pokud API oznámí více výsledků, než dovoluje nastavený limit, běh skončí chybou a předchozí feed zůstane zachován; aplikace tak nebude vydávat neúplný výběr za úplná data. API kvótu je nutné sledovat. Nástroj detailu zakázky se nevolá.
- Pokud MCP změní strukturu odpovědi, workflow skončí chybou nebo upozorní na nerozpoznané záznamy; prázdný/nesprávný feed se nemá vydávat za důkaz, že žádné zakázky neexistují.


## Česká Open Data ISVZ
- Oficiální nová Open Data ISVZ (https://isvz.nipez.cz/opendata/nova) publikují od února 2024 veřejná data Registru veřejných zakázek z Věstníku, NEN, Tender areny a TENDERMARKETu. Měsíční ZIP obsahuje velký JSON; import jej zpracovává streamovaně po dávkách. V části Import dat je nově jediné tlačítko **Načíst a importovat poslední ISVZ**: aplikace získá původní ZIP přes Supabase Edge Function `isvz-archive` (proxy pouze pro pevný oficiální hostitel a validovaný měsíc), stáhne jej v blocích a předá existujícímu Web Workeru. Alternativně lze ZIP uložit do Souborů nebo otevřít oficiální portál. Nejde o naplánovaný automatický import na pozadí; uživatel spouští stažení jedním klepnutím. Importní mapování bylo ověřeno na archivu `VZ-10-2026.zip` (schéma 2.10.2); nejde o nezávislé ověření všech ročních distribucí ani dostupnosti budoucích archivů. Automatizované dotazování frontendového API NIPEZ se nepoužívá. Podrobný audit a limity: [docs/ISVZ-OPEN-DATA.md](docs/ISVZ-OPEN-DATA.md).

## Evropské zakázky z TED
- Samostatný konektor `scripts/fetch-ted-tenders.mjs` používá oficiální TED Search API v3 (`POST https://api.ted.europa.eu/v3/notices/search`) bez API klíče. Dokumentace: https://docs.ted.europa.eu/api/latest/search.html.
- Workflow `.github/workflows/ted-live-monitoring.yml` běží denně v 06:41 UTC; ruční i plánovaný běh používá oficiální cursor pagination (`ITERATION`) až do vyčerpání výsledků; každá stránka má až 250 oznámení. Je nastaven bezpečnostní strop 100 iterací a neúplná odpověď se nikdy nepublikuje.
- Dotaz omezuje zadavatele na Česko (`buyer-country=CZE`), CPV prefixy 7730, 7731, 7734 a 7721, posledních 180 dní a rozsah `ACTIVE`. Používají se pouze nejnovější verze oznámení.
- Výsledek se ukládá odděleně do `data/ted-tenders.json`; při chybě API, neúplné stránkované odpovědi nebo překročení limitu se předchozí feed nepřepíše. ID začínají `ted-`, aby se oddělila od Hlídače státu.
- V aplikaci otevřete Import → Živé zakázky · TED (EU) → Načíst evropské zakázky TED. Import do lokální evidence je výslovný a zachovává stav viděno/archivováno.
- U oznámení s více částmi se jako termín zobrazuje nejbližší dosud neuplynulá lhůta; oznámení se vyřadí jako prošlé pouze tehdy, když jsou prošlé všechny nalezené lhůty částí. Pokud API neposkytne žádnou lhůtu, zůstává termín neověřený.
- TED obsahuje publikovaná oznámení v evropském Věstníku veřejných zakázek; nejde o úplný registr českých zakázek, zejména ne o všechny podlimitní a malé zakázky. Chybějící cena, termín nebo místo se nedoplňují odhadem. Hodnota se převádí na `valueCzk` pouze tehdy, když zdroj výslovně uvádí CZK. Kontrolní běh 30. 11. 2026 v 07:42 UTC načetl 90 oznámení (1 stránka), ponechal 20 aktuálních záznamů a 70 prošlých vyřadil. V tomto konkrétním snímku mělo všech 20 záznamů popis, zadavatele a údaj o místě plnění (včetně územních kódů); 17 mělo termín podání nabídky, 20 samostatnou lhůtu účasti a 17 předpokládanou hodnotu. Jde o časově omezený kontrolní snímek, nikoli garantované pokrytí všech oznámení nebo polí v dalších bězích. Předpokládaná cena se mapuje výhradně z polí `estimated-value-*` a jejich odpovídající měny; pole výsledné ceny se nepoužívají jako odhad zakázky. Pokud více lotů poskytuje nejednoznačné částky, `valueCzk` zůstává prázdné. Kódy místa plnění se uchovávají samostatně v `placeOfPerformance` a nezaměňují se za název obce.
- U každého záznamu je odkaz na oficiální TED detail. Respektujte podmínky opětovného použití a případná práva vztahující se ke konkrétním oznámením.



## Geografické kódy TED
- Kódy NUTS 3 v poli `placeOfPerformance` se v uživatelském rozhraní převádějí na oficiální názvy českých krajů (např. `CZ031` → Jihočeský kraj). Jde o úroveň kraje, nikoli obec nebo přesnou adresu. Přímý údaj `location` má přednost; neznámé české územní kódy se zobrazí jako kódy, nikoli jako odhadnutá lokalita. Číselník: https://docs.ted.europa.eu/eforms/1.15/reference/code-lists/nuts-cze-lvl3.html.

## Zdraví a aktuálnost datových zdrojů
- `data/monitoring-status.json` eviduje poslední pokus, poslední úspěšné načtení, počet záznamů a stav každého automatického zdroje.
- Každý běh Hlídače a TED aktualizuje stav zdroje i při chybě; chyba ani vyčerpaná kvóta nesmí přepsat poslední platný datový feed.
- V aplikaci je stav zobrazen v Import zakázek → Stav datového monitoringu. Stav se vyhodnocuje podle stáří dat: Hlídač 8 dní, TED 48 hodin.
- ISVZ: přímý přístup z GitHub-hosted runnerů na `isvz.nipez.cz:443` končí timeoutem (ověřeno na Ubuntu x64, ARM a macOS ARM). Supabase Edge Function má k oficiálnímu hostiteli přístup a předává originální ZIP do aplikace; uživatel spustí import jedním klepnutím. Plně plánovaný import bez uživatelského zásahu zatím není aktivní. Není dovoleno nahrazovat Open Data scrapingem neveřejných nebo nepovolených API.

## Cloud synchronizace Supabase
- Projekt: `frwzuqwcugghpiysxfbo` (region EU West).
- Tabulka `public.user_workspaces` má RLS a čtyři politiky omezené na `auth.uid() = user_id`; role `anon` nemá přístup.
- RPC `sync_user_workspace(jsonb, bigint)` provádí atomický zápis s kontrolou očekávané revize. Konflikt vrací chybu a data se nepřepisují.
- V aplikaci otevřete Nastavení → Cloud synchronizace, přihlaste se e-mailem a heslem a výslovně zvolte „Zapnout / nahrát tuto evidenci“. Na druhém zařízení se přihlaste stejným účtem a zvolte „Stáhnout cloud“; později se změny načítají automaticky v intervalu 30 sekund.
- První cloudové nahrání může obsahovat lokální zakázky, poznámky, nastavení a historii událostí. Nepovolujte synchronizaci na sdíleném zařízení. Heslo se neukládá; obnovovací token relace je uložen v místním úložišti prohlížeče.
- E-mailové potvrzení nových účtů závisí na nastavení Auth projektu. Pokud je vyžadováno, potvrďte e-mail před přihlášením.
- Supabase Realtime není zatím použit; změny se zjišťují bezpečným dotazem na revizi každých 30 sekund. Offline změny se uchovají lokálně a znovu se odešlou po připojení; při konfliktu je nutné načíst/porovnat cloud ručně.
