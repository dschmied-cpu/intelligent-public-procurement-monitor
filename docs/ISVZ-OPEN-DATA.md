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
- zda existuje samostatná průběžná nebo měsíční distribuce pro aktuální zakázky.

Katalogová metadata uvádějí roční periodicitu; nelze z nich vyvozovat měsíční aktualizaci. Neoficiální technické rozbory mohou sloužit pouze jako investigativní vodítko, nikoli jako produkční kontrakt.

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
