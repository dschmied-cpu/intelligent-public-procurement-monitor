# Changelog

Všechny významné změny projektu IPPM jsou zaznamenávány zde. Datum vydání v1.0.0 bude doplněno až po splnění release checklistu.

## Unreleased – příprava v1.0

### Přidáno
- Český praktický návod pro iPhone: první spuštění, práce se zakázkami, import, cloud, zálohy, export a offline režim.
- Regresní testy sloučení cloudové evidence mezi zařízeními.

### Změněno
- Cloudové slučování zachovává záznamy z obou zařízení a ruční uživatelské úpravy; mazací značky se používají pro uložené filtry, nikoli pro zakázky. Opakované sloučení je idempotentní.
- Release checklist zaznamenává potvrzenou synchronizaci na dvou fyzických iPhonech.
- README opravuje popis architektury a párování importovaných záznamů; rozlišuje archivaci zakázek od odstranění uložených filtrů.
- ICS je popsán jako jednorázový export celodenních událostí do souboru, nikoli jako automatický odběr kalendáře.
- Popis release gate rozlišuje Lighthouse kategorie od samostatné PWA instalovatelnosti a offline ověření.
- M4-02 zůstává částečně ověřený: exportní funkce existuje, ale odběr a aktualizace v iPhone Kalendáři nebyly potvrzeny.

### Ověření
- PR #147: Node testy a Playwright Chromium/WebKit.
- Produkční smoke po sloučení PR #147.
- Fyzická synchronizace dvou iPhonů potvrzena uživatelem dne 14. 12. 2026.

### Poznámky
- Toto není vydání v1.0.0. Verze aplikace zůstává v řadě 0.9.x až do uzavření všech povinných bodů release checklistu.
- Automatický běh Hlídače zůstává pozastaven; kvóta se bez výslovného souhlasu nespotřebovává.
