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

## Co zatím není ověřeno

Při auditu nebylo možné získat přímo z oficiálního webu ISVZ strojově ověřitelný obsah stránky s dokumentací ani přesný odkaz na datový archiv. Z tohoto důvodu nejsou v repozitáři definovány:

- URL šablona ani parametry stahování archivů;
- názvy a časová granularita oficiálních souborů;
- přesná struktura JSON a její verzování;
- stabilní identifikátor zakázky a vazby mezi zakázkou, postupem, částí a oznámením;
- přesná sémantika stavu, data uveřejnění, lhůty, místa plnění a hodnot;
- licence a podmínky opakovaného použití jednotlivých distribucí.

Neoficiální technické rozbory mohou pomoci při následném testování, ale nejsou zdrojem pro produkční endpoint, schéma, licenční tvrzení ani mapování polí.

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
