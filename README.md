# Intelligent Public Procurement Monitor

Jednosouborová česká aplikace pro lokální evidenci veřejných zakázek. Stav implementace a omezení konektorů jsou popsány níže; externí API se nesmí považovat za ověřené bez kontraktových testů.

## Spuštění a nasazení

Aplikaci tvoří `index.html`. Pro plné využití IndexedDB ji publikujte na vlastním HTTPS hostingu (například GitHub Pages); otevření přes `file://` není doporučeno. Všechny zakázky zůstávají v prohlížeči. Pravidelně exportujte JSON zálohu. Na iPhone otevřete HTTPS adresu v Safari → Sdílet → Přidat na plochu.

## Ochrana tokenu

Token Hlídače státu není součástí zdrojového kódu ani JSON zálohy. Zadaný token se ukládá jen lokálně v prohlížeči a klientská aplikace ho neochrání před osobou s přístupem k zařízení. Bez živého kontraktového testu se konektor nepovažuje za ověřený. Pokud byl token někdy zveřejněn, zneplatněte jej a vygenerujte nový v účtu Hlídače státu.

## Testování

Testy a CI se doplní ve fázi implementace. Neověřená funkčnost nebude označena jako hotová. iOS Safari, živé API a nasazení vyžadují ruční ověření.
