# ISVZ – audit oficiálních Open Dat

**Stav: zdroj potvrzen, technický kontrakt zatím neověřen.** Tento dokument brání tomu, aby byl do produkčního monitoringu přidán odhadnutý nebo neoficiálně odvozený endpoint.

## Co je potvrzeno oficiálními zdroji

1. MMR ve zveřejněné odpovědi ze dne 14. 3. 2026 potvrzuje, že **nová Open Data** obsahují veřejné údaje o veřejných zakázkách a zadávacích postupech evidovaných v Registru veřejných zakázek na základě dat z Věstníku veřejných zakázek, NEN, Tender arena a TENDERMARKETu.
2. Nová Open Data pokrývají období **od února 2024**. Původní Open Data pokrývají data do konce ledna 2024.
3. Nová data jsou publikována v **JSON** a MMR uvádí dokumentaci pro pět kategorií:
   - Veřejná zakázka
   - Dynamický nákupní systém
   - Soutěž o návrh
   - Systém kvalifikace
   - Řízení na výběr poddodavatele
4. Oficiální pravidla NIPEZ rozlišují běžné frontendové API od rozhraní určených pro strojové zpracování. Pro automatizaci jsou určena otevřená data ISVZ a příslušná XML rozhraní NEN; automatizované dotazování frontendového API, scraping a reverzní inženýrství jsou zakázané a mohou vést k blokaci.

## Oficiální odkazy

- [ISVZ – nová Open Data](https://isvz.nipez.cz/opendata/nova)
- [ISVZ – rozcestník Open Data](https://isvz.nipez.cz/opendata)
- [Dokumentace JSON formátu – ISVZ](https://isvz.nipez.cz/centrum-podpory/napoveda/webovy-portal-isvz/open-data/nova-open-data-dokumentace-json-formatu)
- [Odpověď MMR ze dne 14. 3. 2026 (PDF)](https://www.mmr.gov.cz/getmedia/e42bc7d7-d766-40de-9582-915d922a5529/MMR-20211-2026-31-ze-dne-14-3-2026.pdf.aspx?ext=.pdf)
- [Pravidla pro používání API systémů NIPEZ](https://podpora.nipez.cz/cs/pravidla-pouziti-sluzeb-nipez/latest/pravidla-pro-pouzivani-api-systemu-nipez)

## Důležité rozlišení: Open Data vs. rozhraní Registru VZ

Aktuální pravidla NIPEZ samostatně popisují Registr veřejných zakázek (RVZ). Potvrzují, že RVZ centrálně eviduje data z certifikovaných elektronických nástrojů a distribuuje je mimo jiné veřejnosti formou Open Dat. Současně však rozlišují službu **publikace otevřených dat** a služby **příjmu/výdeje dat** pro oprávněné konzumenty.

Oficiální dokumentace synchronního a asynchronního API RVZ je zveřejněna pro referenční a testovací prostředí. Tato API proto nelze automaticky považovat za anonymní veřejné Open Data endpointy ani za náhradu veřejných ZIP/JSON distribucí. Jejich použití by vyžadovalo samostatné ověření oprávnění, autentizace, podmínek připojení a provozních limitů.

- [Pravidla NIPEZ – Registr veřejných zakázek](https://podpora.nipez.cz/cs/pravidla-pouziti-sluzeb-nipez/latest/registr-verejnych-zakazek)
- [RVZ – synchronní API, referenční prostředí](https://rvz-ref.nipez.cz/Swagger/index.html)
- [RVZ – asynchronní API, referenční prostředí](https://esb-docs-ref.nipez.cz/docs/rvz/v2/index.html)

Pro tento projekt je nadále cílovým zdrojem veřejná distribuce Open Dat na portálu ISVZ. API RVZ se bez samostatného právního a technického ověření nepoužije.

## Co je nově ověřeno v oficiálním katalogu MMR

Repozitář vydavatele MMR `opendata-mmr/lkod-min` obsahuje oficiální katalogová metadata JSON-LD pro roční datové sady za rok 2025. Metadata potvrzují přímé URL ZIP distribucí, veřejný přístup, roční periodicitu a deklarované podmínky užití. Nejde o neoficiálně odvozenou URL šablonu.

Ověřené distribuce:

| Kategorie | Oficiální ZIP |
|---|---|
| Veřejná zakázka | [VZ-2025_rocni.zip](https://isvz.nipez.cz/sites/default/files/content/opendata-rvz/VZ-2025_rocni.zip) |
| Dynamický nákupní systém | [DNS-2025_rocni.zip](https://isvz.nipez.cz/sites/default/files/content/opendata-rvz/DNS-2025_rocni.zip) |
| Soutěž o návrh | [SON-2025_rocni.zip](https://isvz.nipez.cz/sites/default/files/content/opendata-rvz/SON-2025_rocni.zip) |
| Systém kvalifikace | [SK-2025_rocni.zip](https://isvz.nipez.cz/sites/default/files/content/opendata-rvz/SK-2025_rocni.zip) |
| Řízení na výběr poddodavatele | [RVP-2025_rocni.zip](https://isvz.nipez.cz/sites/default/files/content/opendata-rvz/RVP-2025_rocni.zip) |

Katalogová metadata všech pěti kategorií uvádějí periodicitu `ANNUAL`. U distribuce VZ-2025 jsou výslovně deklarovány tyto podmínky užití: neobsahuje autorská díla, databáze není autorskoprávně chráněná ani chráněná zvláštním právem pořizovatele a neobsahuje osobní údaje. Stejné deklarace jsou uvedeny i v metadatech ostatních čtyř kategorií. Před nasazením je nutné zachovat odkaz na konkrétní metadata a znovu ověřit podmínky pro každou novou roční distribuci.

Oficiální katalogová metadata:

- [VZ-2025.jsonld](https://raw.githubusercontent.com/opendata-mmr/lkod-min/main/datové-sady/VZ-2025.jsonld)
- [DNS-2025.jsonld](https://raw.githubusercontent.com/opendata-mmr/lkod-min/main/datové-sady/DNS-2025.jsonld)
- [SON-2025.jsonld](https://raw.githubusercontent.com/opendata-mmr/lkod-min/main/datové-sady/SON-2025.jsonld)
- [SK-2025.jsonld](https://raw.githubusercontent.com/opendata-mmr/lkod-min/main/datové-sady/SK-2025.jsonld)
- [RVP-2025.jsonld](https://raw.githubusercontent.com/opendata-mmr/lkod-min/main/datové-sady/RVP-2025.jsonld)

## Co stále není ověřeno

Oficiální katalog nyní potvrzuje přesné URL ročních archivů, jejich formát, veřejný přístup a deklarované podmínky užití. Stále však nemáme ověřený obsah archivů ani úplný technický kontrakt potřebný pro produkční import:

- přesnou vnitřní strukturu ZIP a JSON a vztah k aktuální dokumentované verzi schématu;
- velikost, kompresní poměr a praktické limity stažení/rozbalení každé distribuce;
- stabilní identifikátory a vazby mezi zakázkou, postupem, částí a oznámením;
- přesnou sémantiku stavu, data uveřejnění, lhůty, místa plnění a hodnot;
- zda a jak jsou roční archivy opravovány a jak se oznamují nové verze;
- formální publikační kalendář měsíčních archivů a případné zpětné opravy starších měsíců.

Katalogová metadata uvádějí roční periodicitu; nelze z nich vyvozovat měsíční aktualizaci. Neoficiální technické rozbory mohou sloužit pouze jako investigativní vodítko, nikoli jako produkční kontrakt.


## Provozní ověření měsíčního archivu a serverového přenosu – 1. 12. 2026

Byl ověřen konkrétní oficiální měsíční archiv **VZ-10-2026.zip** na hostiteli ISVZ:

- HTTP HEAD: **200 OK**.
- `Content-Type`: `application/zip`.
- `Content-Length`: **27 619 653 bajtů**.
- `Accept-Ranges`: `bytes`; omezený GET vrátil HTTP **206 Partial Content** a platnou ZIP signaturu `50 4B 03 04`.
- Přímý HTTPS přístup z GitHub-hosted Ubuntu x64, Ubuntu ARM64 i macOS ARM64 runnerů končil timeoutem TCP/443. Supabase Postgres i Supabase Edge Function však stejný oficiální hostitel úspěšně dosáhly.
- Funkce `supabase/functions/isvz-archive/index.ts` proto slouží jako úzce vymezený streamovací most: bez parametru měsíce sama vybere nejnovější očekávaný archiv a při HTTP 404 zkusí až dva předchozí měsíce. Volitelný parametr `month=YYYY-MM` zůstává omezen na stejné poslední tři kandidáty. Funkce sestaví pevnou cestu k souboru `VZ-MM-YYYY.zip` na oficiálním hostiteli a přeposílá původní bajty včetně HTTP Range a If-Range. V hlavičce `X-Archive-Name` vrací skutečně vybraný název archivu. Není to obecný proxy server a neprovádí scraping.
- V PWA je připraveno tlačítko pro stažení a přímé předání ZIP do stávajícího lokálního streamovaného importu. Alternativně lze ZIP stáhnout do Souborů.
- Vzdálený JSON se čte v sekvenčních HTTP Range segmentech o velikosti nejvýše 4 MiB s `highWaterMark: 1`; nedochází k souběžnému přednačítání více segmentů ani k vytvoření celého ZIP Blobu. Každý požadavek má 25sekundový limit na navázání odpovědi a čtení segmentu má 30sekundový limit nečinnosti. Edge Function má 20sekundový limit pouze na čekání na hlavičky upstream odpovědi, nikoli na délku samotného streamovaného těla.
- Klient směruje požadavky Edge Function do regionu `eu-central-1` (Frankfurt) přes `forceFunctionRegion`, aby byl proxy server blíže oficiálnímu zdroji ISVZ; tím se nemění CORS hlavičky.
- Při importu PWA požádá o Screen Wake Lock a po návratu z pozadí se jej pokusí obnovit. Podpora závisí na prohlížeči; aplikace proto uživatele výslovně žádá, aby ji během importu ponechal otevřenou.

Toto ověření potvrzuje dostupnost konkrétního měsíčního archivu a funkčnost serverového přenosu. **Neznamená automatický měsíční import na pozadí**: uživatel stále spouští import výslovným stisknutím tlačítka. Publikační datum dalšího měsíce zůstává heuristické; při nedostupném archivu aplikace nabídne oficiální portál.

## Podmínky pro bezpečnou implementaci konektoru

Konektor lze připravit až po získání a ověření oficiálních podkladů:

1. Získat skutečné odkazy na archiv a dokumentaci přímo z oficiálního portálu ISVZ.
2. Ověřit podmínky užití, velikost archivu, časové pokrytí, frekvenci aktualizace a případné zpětné opravy dat.
3. Stáhnout reprezentativní oficiální vzorek a porovnat jeho strukturu s dokumentovanou verzí schématu.
4. Zpracovávat archiv proudově. U velkých JSON souborů nepoužívat načtení celého souboru do paměti přes `JSON.parse`.
5. Ověřit identifikátory a vazby mezi kategoriemi a navrhnout deduplikaci napříč Hlídačem, TED a ISVZ bez slučování odlišných částí zakázky.
6. Normalizovat měny, předpokládanou a vysoutěženou hodnotu, termíny a místo plnění odděleně; neznámé nebo nejednoznačné hodnoty ponechat nevyplněné.
7. Přidat testy pro změnu verze schématu, poškozený/neúplný archiv, opakované záznamy, opravy starších období a bezpečné zachování předchozího feedu.
8. Teprve poté zapnout pravidelnou měsíční aktualizaci a publikaci do samostatného feedu.

## Dopad na současnou aplikaci

Produkční zdroje zůstávají oddělené: Hlídač státu přes serverový MCP workflow a TED přes veřejné Search API. ISVZ zatím není zapojen do automatického sběru. To je záměrné bezpečnostní omezení, nikoli tvrzení, že data ISVZ nejsou veřejně dostupná.


## Provozní ověření distribuce – 30. 11. 2026

Oficiální roční archivy byly ověřeny jako veřejné distribuce v katalogových metadatech MMR. Samotné stažení z hostitele `isvz.nipez.cz` však zatím nebylo z prostředí GitHub Actions úspěšné:

- Run [46354878685](https://github.com/dschmied-cpu/intelligent-public-procurement-monitor/actions/runs/46354878685): první inspekční pokus skončil timeoutem při požadavku HEAD.
- Run [46355896122](https://github.com/dschmied-cpu/intelligent-public-procurement-monitor/actions/runs/46355896122): po úpravě inspektoru již HEAD není blokující; následné čtyři pokusy GET (timeout 120 sekund na pokus) skončily síťovým timeoutem.

Tento výsledek prokazuje nedostupnost archivu z konkrétního běhového prostředí v daném čase, nikoli obecnou nedostupnost veřejného portálu ani chybu datového formátu. Obsah ZIP/JSON proto zůstává neověřený.

### Provozní rozhodnutí

- Inspekční workflow zůstává pouze ruční diagnostikou; není součástí produkčního sběru ani plánovaného nasazení.
- Při timeoutu se nesmí vytvářet prázdný feed, měnit předchozí data ani automaticky přecházet na nedokumentované frontendové API.
- Další pokus má smysl až po potvrzení dostupnosti distribuce správcem NIPEZ nebo po ověření jiného oficiálního způsobu stažení.
- Jakmile bude archiv získán, nejprve se ověří ZIP inventář, JSON metadata, verze schématu, identifikátory a licence; teprve poté se navrhne produkční import.


## Ověření uživatelem poskytnutého archivu VZ-10-2026.zip

**Datum kontroly: 30. 11. 2026.** Byl přímo analyzován soubor `VZ-10-2026.zip`, přiložený uživatelem ke konverzaci. Tento vzorek umožňuje ověřit konkrétní datovou strukturu, nikoli obecnou dostupnost portálu ani podobu všech ostatních kategorií/období.

| Vlastnost | Naměřená hodnota |
|---|---:|
| ZIP | 27 619 653 B (cca 27,6 MB) |
| Jediný soubor v ZIP | `VZ-10-2026.json` |
| Rozbalený JSON | 185 585 390 B (cca 185,6 MB) |
| Verze schématu | `2.10.2` |
| `obdobi_od` | `2026-10-01T00:00:00` |
| `obdobi_do` | `2026-10-31T23:59:59` |
| Záznamy v kořenovém poli `data` | 13 596 |
| Zakázky s odpovídajícím CPV na úrovni zakázky nebo části | 233 |
| Importované části odpovídajících zakázek | 303 |

### Skutečná struktura

JSON má metadata v kořeni (`obdobi_od`, `obdobi_do`, `verze`) a pole `data`. Každý prvek `data` obsahuje obálku `verejna_zakazka` a další související data. Podstatná pole jsou vnořená:

- Název a identifikátor zakázky: `verejna_zakazka.nazev_verejne_zakazky`, `identifikator_NIPEZ`.
- CPV, popis a místa plnění: `verejna_zakazka.predmet` nebo `casti_verejne_zakazky[].predmet`; CPV je v `hlavni_kod_CPV` a `vedlejsi_kod_CPV[]`.
- Zadavatel: `verejna_zakazka.zadavaci_postupy[].zadavatel_zadavaciho_postupu.zadavatele[].subjekt`.
- Identita části: `casti_verejne_zakazky[].identifikator_NIPEZ`.
- Stav, odkaz a lhůty: `casti_verejne_zakazky[].zadavaci_postup_pro_cast`, zejména `stav`, `odkaz_na_profil` a `lhuty[]`.
- Předpokládaná hodnota může být na úrovni zakázky nebo části a její měna je samostatné pole.

Původní obecné mapování polí proto nestačilo: název bylo možné najít v obálce, ale CPV, popis, zadavatele, lhůty a odkaz jsou v dalších vnořených objektech. Import musí mapovat strukturu výslovně a zachovat identifikátor každé části. Importuje se pouze sledovaný CPV rozsah 7730, 7731, 7734 a 7721; dodavatelé a kontaktní osoby z archivu se do přehledu zakázek nekopírují.

### Kvalita a časová použitelnost vzorku

Ve 303 importovaných částech bylo:
- 303 s popisem předmětu;
- 297 s uvedeným místem plnění;
- 303 s identifikovatelným zadavatelem;
- 164 s dostupnou předpokládanou hodnotou;
- 153 s odkazem na profil zadavatele.

Vzorek je měsíční výřez za říjen 2026, nikoli automaticky živý seznam otevřených soutěží. Při kontrole k 30. 11. 2026 měla jedna odpovídající část budoucí lhůtu pro podání nabídky (2. 12. 2026); u ní nebyl ve vzorku vyplněn příznak `aktivni` ani stav řízení, proto se označí `Vyžaduje kontrolu`. Další dvě části v postupu `Užší řízení` mají budoucí lhůtu pro podání žádosti o účast (3. 12. 2026); ty se ponechají v aktivním přehledu podle této účastnické lhůty, odděleně od lhůty pro nabídku. Celkem se tak tři části ponechají v aktivním přehledu a 300 historických, zrušených, dokončených nebo bez aktuální doložené lhůty se uloží do archivu.

Tato analýza potvrzuje formát a mapování pouze pro konkrétní poskytnutý archiv VZ-10-2026. Neprokazuje, že všechny roční archivy, ostatní kategorie ISVZ nebo budoucí verze schématu mají totožnou strukturu. Z 303 importovaných částí se k 30. 11. 2026 tři ponechají v aktivním přehledu (jedna vyžaduje kontrolu, dvě mají budoucí lhůtu pro žádost o účast v užším řízení) a 300 se uloží do přístupného archivu; tím se historické položky nezobrazují jako aktuální soutěže. Automatické stahování ani produkční synchronizace ISVZ se tímto krokem nezapíná.


## Síťová diagnostika GitHub Actions – 30. 11. 2026

V rámci PR #86 byl proveden omezený požadavek na prvních 1 024 bajtů ověřeného oficiálního archivu `VZ-2025_rocni.zip` přímo z GitHub-hosted runneru:

- DNS IPv4 překládá `isvz.nipez.cz` na `212.24.148.44`.
- IPv4 TCP spojení z runneru v oblasti Azure `westus2` skončilo timeoutem po 10 sekundách ještě před přijetím HTTP odpovědi.
- IPv6 záznam nebyl dostupný.
- Diagnostika tak potvrzuje síťovou nedostupnost cílového hostitele z tohoto typu runneru; nejde o chybu ZIP parseru ani o neplatný formát archivu.

Dokud správce hostitele nepovolí egress rozsahy GitHub Actions, nebo nebude k dispozici důvěryhodný runner/prostředí s povoleným přístupem, automatický import z GitHub-hosted runneru nelze spolehlivě zapnout. Nesmí se to maskovat jako úspěšný běh ani obcházet neoficiálním API. V aplikaci proto zůstává ruční import oficiálního ZIP a stav ISVZ je výslovně označen jako neautomatizovaný.
