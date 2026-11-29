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
Odkazy na NEN a Hlídač státu slouží k otevření vyhledávání. Přímé automatické API konektory nejsou v této verzi implementovány ani ověřeny. Zakázky získávejte importem oficiálních exportů nebo ručním záznamem. Skóre relevance je pomocné třídění, nikoli právní nebo zadávací posouzení. Termíny, stav řízení, CPV a hodnoty vždy ověřte v původním profilu zadavatele.

## Testy a CI
- `npm test` spouští statické smoke testy bez externích závislostí.
- GitHub Actions spouští test při push a pull requestu.
- Integrované autotesty v aplikaci kontrolují normalizaci, skóre, jistotu, urgenci a CSV parser.
- iOS Safari, živá data NEN/Hlídače, přístupnost s VoiceOver a produkční hosting vyžadují ruční ověření; nejsou deklarovány jako otestované.

## Nasazení GitHub Pages
V repozitáři otevřete Settings → Pages → Build and deployment → Deploy from a branch → `main` → `/ (root)` → Save. Po publikaci otestujte HTTPS URL na iPhonu. Pro nasazení z PR nejprve zkontrolujte CI a změny.


## Oficiální pravidla zdrojů
- NIPEZ určuje pro strojové zpracování XML rozhraní profilu zadavatele a otevřená data ISVZ. Je nutné respektovat limity a podmínky provozovatele; nepovolený automatizovaný přístup k NEN může vést k blokaci.
- Hlídač státu poskytuje API s kvótami a licenčními podmínkami. Komerční licence a vyšší limity mohou být zpoplatněny.
- Tato verze proto neprovádí skryté scrapování ani neodesílá API tokeny z klientské aplikace. Integrace vyžaduje ověření právního titulu, API kontraktu, autentizace, limitů a vhodné serverové architektury.
