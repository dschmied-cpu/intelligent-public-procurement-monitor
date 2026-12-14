# Changelog

Všechny významné změny projektu IPPM jsou zaznamenávány zde. Datum vydání v1.0.0 bude doplněno až po splnění release checklistu.

## Unreleased – příprava v1.0

### Přidáno
- Český praktický návod pro iPhone: první spuštění, práce se zakázkami, import, cloud, zálohy, export a offline režim.
- Regresní testy sloučení cloudové evidence mezi zařízeními.

### Změněno
- Cloudové slučování zachovává záznamy z obou zařízení, ruční uživatelské úpravy a odstranění; opakované sloučení je idempotentní.
- Release checklist zaznamenává potvrzenou synchronizaci na dvou fyzických iPhonech.
- Popis release gate rozlišuje Lighthouse kategorie od samostatné PWA instalovatelnosti a offline ověření.

### Ověření
- PR #147: Node testy a Playwright Chromium/WebKit.
- Produkční smoke po sloučení PR #147.
- Fyzická synchronizace dvou iPhonů potvrzena uživatelem dne 14. 12. 2026.

### Poznámky
- Toto není vydání v1.0.0. Verze aplikace zůstává v řadě 0.9.x až do uzavření všech povinných bodů release checklistu.
- Automatický běh Hlídače zůstává pozastaven; kvóta se bez výslovného souhlasu nespotřebovává.
