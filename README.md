# Intelligent Public Procurement Monitor (IPPM)

Česká, mobilně orientovaná PWA pro lokální evidenci a vyhodnocování veřejných zakázek se zaměřením na sečení, údržbu zeleně, silniční vegetaci, arboristiku a péči o krajinu.

## Co aplikace umí
- Mobilní PWA s odděleným aplikačním JavaScriptem v `src/` a styly v `css/`; bez externích frameworků a CDN.
- Lokální databáze IndexedDB s fallbackem do localStorage; volitelná cloudová synchronizace vlastního pracovního prostoru přes Supabase.
- Ruční zadávání, editace, označení jako viděné, archivace, samostatný přehled archivu a obnovení zakázky z archivu.
- Import JSON, CSV, XML a strukturovaného textu s náhledem před uložením.
- Import ISVZ ZIP archivu streamovaně přes Web Worker, po dávkách; limit 512 MB pro ZIP a 1 GB pro rozbalený JSON. Ověřené mapování schématu 2.10.2: kořenové `data[]` → `verejna_zakazka` → `casti_verejne_zakazky` / `zadavaci_postup_pro_cast`. Importují se pouze části s CPV prefixy 7730, 7731, 7734 a 7721; identita části se zachovává podle `identifikator_NIPEZ`. ZIP64 a šifrované archivy nejsou podporovány.
- Opakovaný import páruje záznamy podle identifikátorů zdrojů a identity části zakázky; u ISVZ se zachovává identifikátor NIPEZ. Před potvrzením importu aplikace ukazuje počty nových a aktualizovaných záznamů.
- Relevance 0–100 podle CPV, klíčových a vylučujících slov, hodnoty a termínu; samostatná jistota vyplněnosti dat.
- Přehled termínů, urgentní zakázky, vyhledávání a řazení.
- Export JSON, CSV, ICS a tisk do PDF. CSV používá UTF-8 BOM, české názvy sloupců, středník a normalizaci mezer; zachovává zdrojovou hodnotu, měnu, oba typy lhůt a identifikátor ISVZ. Tisk vytváří samostatný dokument pouze se zakázkami.
- Profesionálně přepracované responzivní rozhraní pro mobilní i desktopové zobrazení.
- Demo data jsou vždy výslovně označena a lze je samostatně odstranit.
- Nastavení CPV, klíčových slov, hodnoty, krajů a vzhledu.
- Offline shell přes service worker a manifest; instalace PWA vyžaduje HTTPS.
- Autotest základních logických funkcí v UI.

## Praktický návod pro iPhone

### 1. První spuštění
1. Otevřete [IPPM](https://dschmied-cpu.github.io/intelligent-public-procurement-monitor/) v Safari na iPhonu.
2. Pro instalaci klepněte na **Sdílet → Přidat na plochu**. Aplikaci pak spouštějte ikonou IPPM; instalace vyžaduje HTTPS.
3. V úvodním nastavení vyberte kraje a CPV, které chcete sledovat. Doporučené nastavení lze upravit nebo přeskočit.
4. V Nastavení zkontrolujte vzhled a případně doplňte vlastní klíčová slova a cenové limity.

### 2. Běžná práce se zakázkami
- Na přehledu otevřete zakázku klepnutím na její řádek/kartu. V detailu vždy ověřte zadavatele, CPV, termín, hodnotu a původní odkaz.
- Skóre 0–100 je orientační relevance, nikoli právní posouzení. Chybějící údaje nejsou odhadovány.
- Zakázku zařaďte do pracovního stavu **Zajímá mě → Připravuji → Podáno → Vyhráno / Prohráno / Nezájem**.
- Do detailu doplňte vlastní poznámky a odškrtávejte pracovní checklist. Uživatelské úpravy jsou oddělené od údajů dodaných zdrojem.
- Používejte hledání, řazení, krajské filtry a uložené filtry. Archivované zakázky najdete v Archivu; lze je obnovit.

### 3. Import dat
1. Otevřete **Import**.
2. Pro aktuální veřejná data použijte tlačítko **Načíst a importovat poslední dostupný ISVZ archiv**. Nechte aplikaci otevřenou, dokud importní worker nedokončí zpracování.
3. Případně vyberte soubor JSON, CSV, XML nebo podporovaný ZIP z aplikace Soubory a zkontrolujte náhled před potvrzením importu.
4. Živé feedy Hlídače a TED se načítají výslovným klepnutím. Samotné načtení feedu neznamená automatické přidání všech záznamů do vaší evidence.
5. Při opakovaném importu se záznamy párují a aktualizují; před potvrzením vždy zkontrolujte počet nových a aktualizovaných položek.

### 4. Cloud synchronizace mezi iPhony
1. Na prvním zařízení otevřete **Nastavení → Cloud synchronizace**, přihlaste se nebo vytvořte účet a zvolte **Zapnout / nahrát tuto evidenci**.
2. Na druhém iPhonu otevřete stejnou HTTPS aplikaci, přihlaste se stejným účtem a zvolte **Stáhnout cloud**, pokud je cloudová evidence již vytvořena.
3. Po zapnutí synchronizace aplikace průběžně kontroluje cloudovou revizi a změny odesílá při dostupném připojení. Synchronizace slučuje zakázky z obou zařízení a zachovává jejich ruční úpravy i pracovní stav. Mazací značky se týkají uložených filtrů, nikoli zakázek; jednotlivé zakázky se nemažou, ale archivují. Opakované sloučení je idempotentní.
4. Před cloudovým sloučením, které mění místní evidenci, a před ručním načtením cloudové verze aplikace vytváří místní zálohu. Přesto před zapnutím cloudu doporučujeme samostatně exportovat JSON.
5. Po změně na jednom zařízení nechte aplikaci otevřenou a online; na druhém ověřte, že se změna propsala. Nepoužívejte cloud na sdíleném zařízení a po použití se odhlaste.

### 5. Záloha, obnova a export
- V části **Import / Záloha** vytvořte JSON zálohu a uložte ji do aplikace Soubory nebo na bezpečné místo. JSON může obsahovat obchodní a pracovní informace.
- Obnovu provádějte přes import záložního JSON. Před potvrzením zkontrolujte náhled a cílové zařízení.
- CSV slouží pro tabulkové zpracování. Export ICS stáhne soubor `ippm-terminy.ics` s celodenními událostmi pro zakázky s platným datem lhůty; nejde o automaticky synchronizovaný odběr kalendáře. Export je jednorázový snímek evidence v okamžiku stažení. Tisk/PDF vytvoří přehled zakázek.
- Zálohu pravidelně aktualizujte, zejména před importem velkého archivu, obnovou cloudu nebo změnou zařízení.

### 6. Offline režim a řešení potíží
- Po prvním načtení online může service worker zpřístupnit aplikační shell offline. Aktualizace feedů a cloudová synchronizace vyžadují připojení.
- Pokud se aplikace po nasazení chová jako starší verze, zavřete ji, znovu otevřete v Safari a obnovte stránku; při instalované PWA ji ukončete a spusťte znovu.
- Pokud cloud hlásí chybu, nemažte místní data. Zkontrolujte připojení a přihlášení; ověřte, zda druhé zařízení používá stejný účet. Při konfliktu nebo chybě zachovejte JSON zálohu a poznamenejte si chybovou hlášku.
- Pokud se import zastaví, nechte aplikaci otevřenou a zkontrolujte stav importu. U velkých ZIP archivů může zpracování trvat déle; nepouštějte souběžně druhý import.
- Termíny, stav řízení, CPV, cenu a zadávací podmínky vždy ověřte na původním profilu zadavatele.

Pro trvalé úložiště, service worker a instalaci je nutné HTTPS publikování. Lokální otevření souboru `index.html` slouží pouze k základnímu vyzkoušení a neposkytuje plnohodnotné prostředí PWA.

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
- Ruční běh má bezpečný výchozí limit 1 stránka; lze jej zvýšit na 2 nebo 3. Každý požadavek spotřebovává kvótu účtu. Ruční spuštění má smysl pouze po obnovení kvóty.
- Výstup se publikuje do `data/live-tenders.json` a workflow jej commitne do `main`, pouze pokud se obsah změnil. GitHub Pages pak publikuje aktualizovaný feed.
- V PWA otevřete Import → Živé zakázky → Načíst živé zakázky. Načtení je výslovné; existující lokální evidence se nepřepisuje a stav „viděno/archivováno“ se zachovává.
- Záznam bez ověřitelného `source_Url` se nezveřejní. U každé zakázky musí zůstat odkaz na původní zdroj. Licence je CC BY 4.0, pokud konkrétní záznam nestanoví jinak.
- Po načtení živého feedu aplikace zobrazí datovou kvalitu jednotlivých polí: ověřené/chybějící termíny, dostupnost ceny a lokality. Chybějící údaje se nedoplňují odhadem a záznamy bez ceny či lokality zůstávají dohledatelné přes původní zdroj.
- Rozsah jednoho běhu: nejvýše 3 stránky (150 výsledků). Pokud API oznámí více výsledků, než dovoluje nastavený limit, běh skončí chybou a předchozí feed zůstane zachován; aplikace tak nebude vydávat neúplný výběr za úplná data. API kvótu je nutné sledovat. Nástroj detailu zakázky se nevolá.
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
- Supabase Realtime není zatím použit; změny se zjišťují bezpečným dotazem na revizi. Offline změny se uchovají lokálně a znovu se odešlou po připojení. Sloučení pracovního prostoru zachovává záznamy z obou zařízení a ruční uživatelské úpravy; mazací značky se používají pro uložené filtry, ne pro zakázky, které lze archivovat a obnovit. Opakované sloučení je idempotentní. Před přepsáním lokální evidence se ukládá záloha. Pokud synchronizace selže, lokální evidence zůstává zachována.
