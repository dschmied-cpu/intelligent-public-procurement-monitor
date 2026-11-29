import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
test('HTML is Czech and has mobile viewport',()=>{assert.match(html,/<html lang="cs">/);assert.match(html,/name="viewport"/)});
test('no external framework or CDN',()=>{assert.doesNotMatch(html,/<script[^>]+src=/i);assert.doesNotMatch(html,/<link[^>]+stylesheet[^>]+href="https?:/i)});
test('local database and fallback exist',()=>{assert.match(html,/indexedDB\.open/);assert.match(html,/localStorage\.setItem/)});
test('import and export workflows exist',()=>{for(const token of ['parseCSV','parseXML','parseText','function backup','function csv','function ics'])assert.ok(html.includes(token),token)});
test('source connectors are honestly documented',()=>{assert.match(html,/Živé konektory zatím nejsou v této verzi implementovány/);assert.match(readme,/nejsou v této verzi implementovány ani ověřeny/);assert.doesNotMatch(html,/AbortSignal/)});
test('user content is escaped before HTML rendering',()=>{assert.match(html,/const esc=/);assert.match(html,/function card\(/)});
test('PWA shell is referenced',()=>{assert.match(html,/manifest\.webmanifest/);assert.match(html,/serviceWorker\.register/)});
test('inline JavaScript parses',()=>{const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];assert.equal(scripts.length,1);new vm.Script(scripts[0][1])});

test('CSP omezuje zdroje a zakazuje formulářové odesílání',()=>{assert.match(html,/Content-Security-Policy/);for(const token of ["default-src 'none'","script-src 'unsafe-inline'","style-src 'unsafe-inline'","connect-src https:\/\/api\.hlidacstatu\.cz https:\/\/nen\.nipez\.cz","base-uri 'none'","form-action 'none'"])assert.ok(html.includes(token),token)});
test('jednosouborová aplikace zůstává pod limitem 150 kB',()=>{assert.ok(Buffer.byteLength(html,'utf8')<=150*1024)});
