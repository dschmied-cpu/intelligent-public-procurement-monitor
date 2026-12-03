# ISVZ automatický feed – technický návrh

**Stav:** návrh implementace; automatické stahování ani publikace nejsou zapnuté.

## Rozhodnutí

1. Automatický sběr bude samostatný serverový workflow. Nebude spouštět Hlídač ani používat jeho kvótu.
2. Zdroj zůstane výhradně oficiální měsíční ZIP distribuce ISVZ. Přenos povede přes existující úzce vymezenou Supabase Edge Function; žádné frontendové API ani scraping.
3. Pro každý běh se explicitně určí očekávaný měsíc. Před stažením se provede kontrola dostupnosti přes HEAD (Edge Function ji technicky realizuje jednobajtovým Range GET, protože upstream HEAD může váznout).
4. Samotné zpracování poběží proudově přes HTTP Range. Celý ZIP ani rozbalený JSON se nesmí načítat do paměti.
5. Mapování zajistí výhradně `IPPMIsvzMapper.mapRecord()`. ID zůstává `isvz-<sourceId>`, shodné s ručním importem.
6. Výsledný feed bude samostatný `data/isvz-tenders.json`; jeho generování nebude měnit lokální databázi, uživatelské záznamy, archiv ani cloud workspace.
7. Aplikace nabídne samostatnou akci pro načtení publikovaného ISVZ feedu. Ta použije existující `cleanTender()`, `upsertMany()` a `mergeImportedTender()`, aby zachovala současná pravidla ochrany uživatelských úprav.
8. Měsíční běhy budou akumulovat záznamy podle stabilního ISVZ ID. Záznam, který v novém měsíci chybí, se automaticky nemaže; změny existujícího ID se aktualizují pouze z novějšího ověřeného archivu.
9. Metadata feedu ponesou název archivu, období z JSON `obdobi_od/obdobi_do`, čas stažení, verzi schématu, velikost, SHA-256 a počty načtených, CPV odpovídajících, mapovaných a duplicitních záznamů.
10. Uživatelské rozhraní zobrazí „Stav k <měsíc archivu>“ podle období uvnitř JSON, nikoli podle data běhu workflow.

## Ochranné podmínky publikace

- Přesná shoda očekávaného názvu archivu a měsíce v metadatech JSON.
- Podporovaná verze schématu, právě jeden JSON soubor v ZIP, úplné rozbalení a kontrola integrity ZIP.
- Počet zpracovaných záznamů musí odpovídat skutečně dokončenému průchodu polem `data`; nulový nebo strukturálně neplatný výsledek je chyba.
- Každý mapovaný záznam musí mít stabilní ID a projít kontrolou datových typů a základních polí.
- Duplicitní ID v rámci nového archivu se nesmí tiše přepsat; běh se zastaví nebo je vyřeší explicitní deterministické pravidlo s testem.
- Výstup se sestaví do dočasného souboru, znovu načte a validuje. Teprve poté se atomicky nahradí pracovní feed.
- Pokud libovolná kontrola selže, poslední platný `data/isvz-tenders.json` zůstane nedotčen. Stav monitoringu zaznamená neúspěšný pokus bez posunu posledního úspěchu.

## Historické pokrytí a limity

Současná Edge Function povoluje pouze tři poslední měsíční archivy. To nestačí pro počáteční historický backfill. Před jeho implementací je nutné ověřit dostupnost konkrétních starších měsíčních distribucí a případných ročních archivů. Rozšíření proxy smí přijímat pouze validní měsíc v pevně stanoveném historickém rozsahu a vždy sestavovat pevnou oficiální cestu; nesmí vzniknout obecný proxy endpoint.

Backfill se nejprve provede jako diagnostický běh bez publikace. Změří se velikost archivů, doba přenosu a skutečný egress Supabase. Teprve podle výsledků se stanoví bezpečná velikost dávek a rozsah historie. Měsíční archiv se považuje za opravovatelný snapshot svého období; opakovaný import stejného měsíce proto musí být idempotentní a aktualizovat odpovídající ID.

Egress automatického i ručního importu lze měřit bez nové databázové tabulky pomocí Supabase Edge logs. Je však nutné sčítat `response.headers.content_length` pouze u odpovědí s tělem a vyloučit HEAD: Edge Function vrací u HEAD celkovou velikost archivu v hlavičce, ale tělo neposílá. Součet deklarovaných délek těla u GET/206 podle cesty funkce a časového okna zachytí přenesené Range segmenty včetně opakování; jde o deklarované délky odpovědí, nikoli síťový byte-counter na transportní vrstvě. Workflow navíc uloží vlastní počet přijatých bajtů do metadat běhu. Tím se oddělí přenos přes Supabase od případných opakování a ztrát na klientovi.

## Nasazovací pořadí

1. Ověřit oficiální dostupnost archivů pro historické měsíce a přesné limity přenosu.
2. Připravit proudový Node.js čteč ZIP/JSON a testy nad reprezentativními fixture; bez síťového běhu.
3. Přidat bezpečné rozšíření proxy a diagnostiku egressu; otestovat pouze omezené HEAD/Range požadavky.
4. Připravit akumulátor feedu, validaci, metadata a ochranu posledního platného výstupu.
5. Doplnit klientské načtení feedu a zobrazení data archivu; otestovat ochranu uživatelských změn.
6. Spustit diagnostický workflow bez publikace, následně PR CI a produkční smoke test.
7. Automatický plán a produkční publikaci zapnout až po kontrole kompletního PR a ověření dat.

## Výslovně mimo rozsah

- Žádné slučování napříč ISVZ, TED a Hlídačem.
- Žádná změna stávajících ID ani dedupe klíče.
- Žádný zápis do lokální/cloud databáze při automatickém běhu.
- Žádné spuštění Hlídače na pozadí ani spotřeba jeho kvóty.
- Žádná publikace částečného, neověřeného nebo prázdného feedu.


## Diagnostika proxy bez stahování archivu

Ve větvi `feat/isvz-monthly-feed` je připraven samostatný ručně spouštěný workflow `.github/workflows/isvz-proxy-diagnostic.yml` a skript `scripts/inspect-isvz-proxy.mjs`. Používají výhradně existující oficiální ISVZ Edge Function. Kontrola provede HEAD (Edge Function upstreamově ověřuje jeden bajt), následně stáhne přes Range pouze prvních 32 bajtů a ověří ZIP signaturu, název archivu, měsíc, velikost, Content-Range a podporu Range. Maximální akceptovaná velikost odpovídá limitu importního klienta 512 MiB.

Diagnostika nestahuje celý archiv, nečte ani nemapuje JSON, nic neukládá do databáze a nic nepublikuje. Report obsahuje pouze technická metadata. Parametr měsíce je záměrně omezen na tři měsíce, které aktuálně povoluje Edge Function. Tímto nástrojem proto nelze prokázat historickou dostupnost starších archivů; k tomu bude nutné nejprve ověřit oficiální katalog/distribuce a připravit úzce omezené rozšíření proxy.


## Historický základ – oficiální roční archiv 2025

Oficiální katalog MMR `opendata-mmr/lkod-min` publikuje pro kategorii Veřejná zakázka datovou sadu **Veřejné zakázky za rok 2025** s roční periodicitou a přímou distribucí `VZ-2025_rocni.zip`. To je doložený kandidát pro historický základ; není to odhadnutá URL šablona. Odpověď MMR současně vymezuje nová Open Data od února 2024 a původní Open Data do konce ledna 2024. Starý formát proto nesmíme bez samostatného mapperu přimíchat do nového feedu.

- Katalogová metadata: https://raw.githubusercontent.com/opendata-mmr/lkod-min/main/datové-sady/VZ-2025.jsonld
- Oficiální distribuce: https://isvz.nipez.cz/sites/default/files/content/opendata-rvz/VZ-2025_rocni.zip
- Odpověď MMR: https://www.mmr.gov.cz/getmedia/e42bc7d7-d766-40de-9582-915d922a5529/MMR-20211-2026-31-ze-dne-14-3-2026.pdf.aspx?ext=.pdf

### Návrh bezpečného ověření ročního archivu

Ve větvi `feat/isvz-annual-archive-probe` je připraven návrh rozšíření stejné úzce vymezené Edge Function a ruční diagnostiky o jediný explicitní archiv `VZ-2025_rocni.zip`. Roční parametr je allowlistovaný pouze na rok 2025; nelze zadat obecnou URL ani libovolný soubor. Diagnostika má stejný rozsah jako měsíční: HEAD (na upstreamu realizovaný jedním bajtem), následně Range 0–31, kontrola ZIP signatury, přesného názvu a velikosti. Žádný celý archiv se nestahuje.

**Toto rozšíření není nasazeno v Supabase a produkční proxy stále přijímá pouze měsíční archivy.** PR musí projít CI a následně vyžaduje samostatné schválení a nasazení Edge Function. Teprve po tom lze ručně spustit roční diagnostiku a změřit velikost a dostupnost archivu.

### Bezpečný model historického pokrytí

1. Roční archiv 2025 použít jako kandidáta pro počáteční historické načtení po ověření skutečného JSON období, schématu, ZIP integrity a egressu.
2. Měsíční archivy 2026 přidávat do akumulovaného feedu; nespoléhat na to, že poslední měsíční soubor obsahuje všechny starší otevřené zakázky.
3. Deduplikovat pouze uvnitř ISVZ přes stabilní identitu zakázky a části; stávající veřejná ID aplikace zůstanou `isvz-<sourceId>`.
4. Při opakovaném výskytu stejné identity ukládat původní období a verzi zdroje. Přepsání polí připustit až po ověření, že novější snapshot skutečně představuje novější stav, nikoli jen jiný výřez.
5. Nepřítomnost záznamu v novějším archivu nepovažovat za důvod k jeho smazání. Budoucí lhůty z historických období zůstanou v akumulaci, dokud je bezpečně nevyřadí ověřený stav/termín.
6. Rok 2024 zůstává samostatnou otevřenou otázkou: katalogová metadata aktuálně ověřená pro roční distribuci pokrývají 2025; z toho nelze vyvozovat, že roční distribuce 2024 neexistuje. Musí se dohledat v oficiálním katalogu nebo potvrdit MMR. Původní Open Data do ledna 2024 se zpracují jen odděleně, pokud budou pro projekt relevantní.
