# Changelog

Všechny významné změny projektu IPPM jsou zaznamenávány zde. Datum připraveného vydání v1.0.0: 15. 12. 2026. Publikace vydání proběhne až po sloučení PR, zeleném Production Smoke a Pages na přesném merge SHA a výslovném souhlasu vlastníka.

## 1.0.0 – 15. 12. 2026

### Přidáno
- Český praktický návod pro iPhone: první spuštění, práce se zakázkami, import, cloud, zálohy, export a offline režim.
- Regresní testy sloučení cloudové evidence mezi zařízeními.

### Změněno
- Cloudové slučování zachovává záznamy z obou zařízení a ruční uživatelské úpravy; mazací značky se používají pro uložené filtry, nikoli pro zakázky. Opakované sloučení je idempotentní.
- Release checklist zaznamenává potvrzenou synchronizaci na dvou fyzických iPhonech.
- README opravuje popis architektury a párování importovaných záznamů; rozlišuje archivaci zakázek od odstranění uložených filtrů.
- ICS je popsán jako jednorázový export celodenních událostí do souboru, nikoli jako automatický odběr kalendáře.
- Popis release gate rozlišuje Lighthouse kategorie od samostatné PWA instalovatelnosti a offline ověření.
- M4-02: ruční jednorázový ICS export celodenních událostí je ověřen automatickým testem; automatický odběr kalendáře není součástí v1.0.

### Ověření
- PR #147: Node testy a Playwright Chromium/WebKit.
- Produkční smoke po sloučení PR #147.
- Fyzická synchronizace dvou iPhonů potvrzena uživatelem dne 14. 12. 2026.

### Poznámky
- Vydání v1.0.0 bylo publikováno 15. 12. 2026; tag `v1.0.0` a GitHub Release jsou dostupné v repozitáři.
- Automatický běh Hlídače zůstává pozastaven; bez výslovného souhlasu vlastníka se nespouští ani nespotřebovává kvóta.
- M4-01 – automatický ISVZ feed – je odložen do v1.1 a není součástí vydání v1.0.0.
