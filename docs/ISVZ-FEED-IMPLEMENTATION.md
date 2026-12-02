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
