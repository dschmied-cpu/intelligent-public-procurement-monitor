# Roadmapa IPPM v1.1

Tento dokument zachycuje pouze schválené navazující body po vydání v1.0.0. Nové položky se nepřidávají bez předchozího souhlasu vlastníka.

## 1. Stabilita testu rozložení na iPhonu – issue #161

- Stav: přijaté riziko; issue [#161](https://github.com/dschmied-cpu/intelligent-public-procurement-monitor/issues/161) zůstává OPEN.
- Řešit při dalším selhání příslušného CI testu nebo nejpozději před přípravou vydání v1.1.
- Zhoršení poznáme podle opakovaného selhání testu rozložení v iPhone-sized WebKit emulaci, nutnosti opakování testu (retry), případně podle viditelného posunu značky do oblasti výřezu nebo zhoršení dosažitelnosti navigace na iPhonu.
- Cílem opravy bude odstranit příčinu nestability, nikoli pouze zvýšit počet opakování testu.

## 2. M4-01 – ISVZ feed

- První plánovaná položka v1.1: automatický ISVZ feed.
- Použít pouze oficiální a dokumentovanou cestu; žádné scrapingové ani neoficiální API.
- Zahájení analýzy nebo implementace je podmíněno předchozím výslovným souhlasem vlastníka.

## 3. Řízení rozsahu

- Žádné nové položky, změny rozsahu ani další závazky nepřidávat bez předchozího schválení vlastníka.
