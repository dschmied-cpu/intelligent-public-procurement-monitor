# Intelligent Public Procurement Monitor (IPPM)

Česká, mobilně orientovaná PWA pro lokální evidenci a vyhodnocování veřejných zakázek se zaměřením na sečení, údržbu zeleně, silniční vegetaci, arboristiku a péči o krajinu.

## Co aplikace umí
- Jednosouborové uživatelské rozhraní v `index.html`, bez frameworků a CDN.
- Lokální databáze IndexedDB s fallbackem do localStorage.
- Ruční zadávání, editace, označení jako viděné, archivace a detail zakázky.
- Import JSON, CSV, XML a strukturovaného textu s náhledem před uložením.
- Deduplikace podle názvu, zadavatele a termínu.
- Relevance 0–100 podle CPV, klíčových a vylučujících slov, hodnoty a termínu; samostatná jistota vyplněnosti dat.
- Přehled termínů, urgentní zakázky, vyhledávání a řazení.
- Export JSON, CSV, ICS a tisk do PDF.
- Demo data jsou vždy výslovně označena a lze je samostatně odstranit.
- Nastavení CPV, klíčových slov, hodnoty, krajů a vzhledu.
- Offline shell přes service worker a manifest; instalace PWA vyžaduje HTTPS.
- Autotest základních logických funkcí v UI.

## Spuštění
Otevřete `index.html` lokálně pro základní vyzkoušení. Pro trvalé úložiště, service worker a instalaci na iPhone publikujte repozitář přes GitHub Pages nebo jiný HTTPS hosting. Na iPhonu otevřete HTTPS adresu v Safari → Sdílet → Přidat na plochu.

## Data a soukromí
Zakázky a nastavení zůstávají v lokálním prohlížeči. Aplikace nemá vlastní backend a nic nesynchronizuje mezi zařízeními. JSON záloha může obsahovat obchodní informace. Pravidelně ji exportujte a bezpečně uchovávejte. Veřejné HTML neumí bezpečně skrýt tajný API token; žádný token nevkládejte do zdrojového kódu.

## Zdroje a limity
- Hlídač státu: oficiální MCP server aktuálně dokumentuje nástroje `search_public_tenders`, `get_public_tender_detail` a `list_public_tender_cpv_groups`; vyžaduje registraci a doporučuje OAuth 2.0 (alternativně osobní Bearer token). Přímé napojení do této statické aplikace ale není hotové: chybí MCP klient s OAuth/PKCE, správa krátkodobých tokenů a bezpečné ověření CORS/transportu. Starší REST API dokumentace pro zakázky popisuje zejména ingestní workflow `VZProfilesList`/`VZList`/`VZDetail`, nikoli jednoduché veřejné vyhledávací API. Nezaměňovat jej za endpoint pro monitoring. Token se nesmí commitovat ani vložit do veřejného HTML. Dokumentace: https://mcp.api.hlidacstatu.cz/doc a https://github.com/HlidacStatu/verejne-zakazky.
- NEN: automatizované dotazy do frontendového API nejsou povolenou cestou pro strojový sběr. NIPEZ výslovně určuje pro strojové zpracování XML rozhraní profilu zadavatele a otevřená data ISVZ: https://isvz.nipez.cz/opendata. Automatizovaný scraping UI/API může vést k blokaci. Viz https://podpora.nipez.cz/cs/pravidla-pouziti-sluzeb-nipez/latest/pravidla-pro-pouzivani-api-systemu-nipez.
- Aplikace zatím neprovádí automatické živé dotazy na tyto zdroje. Import podporuje lokální JSON, CSV, XML, HTML tabulky a strukturovaný text; zdrojová data je nutné získávat přes oprávněné rozhraní/export.
- Skóre relevance je pomocné třídění, nikoli právní nebo zadávací posouzení. Termíny, stav řízení, CPV a hodnoty vždy ověřte v původním profilu zadavatele.

## Testy a CI
- `npm test` spouští Node.js smoke testy.
- `npm run test:e2e` spouští Playwright testy v Chromium a WebKit v desktopové i mobilní emulaci iPhonu.
- GitHub Actions instaluje oba browser enginy a spouští oba testovací kroky při push a pull requestu.
- E2E scénáře kontrolují náhled importu JSON, CSV, XML, HTML a strukturovaného textu a odmítnutí XML s DTD/ENTITY.
- Reálné iOS Safari (iPhone), VoiceOver, živé API a produkční hosting vyžadují fyzické/účtové ověření; jsou NOT TESTED. Emulace iPhonu v Playwright WebKit není skutečné iOS Safari.

## Nasazení GitHub Pages
V repozitáři otevřete Settings → Pages → Build and deployment → Deploy from a branch → `main` → `/ (root)` → Save. Po publikaci otestujte HTTPS URL na iPhonu. Pro nasazení z PR nejprve zkontrolujte CI a změny.


## Oficiální pravidla zdrojů
- NIPEZ určuje pro strojové zpracování XML rozhraní profilu zadavatele a otevřená data ISVZ. Je nutné respektovat limity a podmínky provozovatele; nepovolený automatizovaný přístup k NEN může vést k blokaci.
- Hlídač státu poskytuje API s kvótami a licenčními podmínkami. Komerční licence a vyšší limity mohou být zpoplatněny.
- Tato verze proto neprovádí skryté scrapování ani neodesílá API tokeny z klientské aplikace. Integrace vyžaduje ověření právního titulu, API kontraktu, autentizace, limitů a vhodné serverové architektury.
