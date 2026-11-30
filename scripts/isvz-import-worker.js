'use strict';

const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const MAX_JSON_BYTES = 1024 * 1024 * 1024;
const BATCH_SIZE = 150;

function findZipEntry(file) {
  return file.slice(Math.max(0, file.size - 65557)).arrayBuffer().then(buffer => {
    const view = new DataView(buffer);
    let eocd = -1;
    for (let i = view.byteLength - 22; i >= 0; i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Soubor není platný ZIP archiv (chybí centrální adresář).');
    const count = view.getUint16(eocd + 10, true);
    const centralSize = view.getUint32(eocd + 12, true);
    const centralOffset = view.getUint32(eocd + 16, true);
    if (count === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
      throw new Error('ZIP64 archiv zatím není podporován. Použijte standardní ZIP archiv.');
    }
    if (centralOffset + centralSize > file.size) throw new Error('ZIP archiv má poškozený centrální adresář.');
    return { count, centralOffset, centralSize };
  }).then(async meta => {
    const buffer = await file.slice(meta.centralOffset, meta.centralOffset + meta.centralSize).arrayBuffer();
    const view = new DataView(buffer);
    const decoder = new TextDecoder('utf-8');
    const jsonEntries = [];
    let offset = 0;
    for (let i = 0; i < meta.count; i++) {
      if (view.getUint32(offset, true) !== 0x02014b50) throw new Error('ZIP obsahuje neplatný záznam centrálního adresáře.');
      const flags = view.getUint16(offset + 8, true);
      const method = view.getUint16(offset + 10, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const uncompressedSize = view.getUint32(offset + 24, true);
      const nameLength = view.getUint16(offset + 28, true);
      const extraLength = view.getUint16(offset + 30, true);
      const commentLength = view.getUint16(offset + 32, true);
      const localOffset = view.getUint32(offset + 42, true);
      const nameBytes = new Uint8Array(buffer, offset + 46, nameLength);
      const name = decoder.decode(nameBytes);
      if (!name.endsWith('/') && /\.json$/i.test(name)) jsonEntries.push({ name, flags, method, compressedSize, uncompressedSize, localOffset });
      offset += 46 + nameLength + extraLength + commentLength;
    }
    if (jsonEntries.length !== 1) throw new Error('Archiv musí obsahovat právě jeden JSON soubor. Nalezeno: ' + jsonEntries.length + '.');
    const entry = jsonEntries[0];
    if (entry.flags & 1) throw new Error('Šifrované ZIP archivy nejsou podporovány.');
    if (![0, 8].includes(entry.method)) throw new Error('Nepodporovaná ZIP komprese: ' + entry.method + '.');
    if (entry.compressedSize === 0xffffffff || entry.uncompressedSize === 0xffffffff || entry.localOffset === 0xffffffff) throw new Error('ZIP64 archiv zatím není podporován. Použijte standardní ZIP archiv.');
    if (entry.uncompressedSize > MAX_JSON_BYTES) throw new Error('Rozbalený JSON překračuje bezpečnostní limit 1 GB.');
    const header = await file.slice(entry.localOffset, entry.localOffset + 30).arrayBuffer();
    const local = new DataView(header);
    if (local.getUint32(0, true) !== 0x04034b50) throw new Error('ZIP lokální hlavička je poškozená.');
    const dataOffset = entry.localOffset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
    if (dataOffset + entry.compressedSize > file.size) throw new Error('ZIP obsahuje neúplná komprimovaná data.');
    return { entry, dataOffset };
  });
}

async function* jsonObjects(stream) {
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let prefix = '';
  let foundArray = false;
  let inObject = false;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  let objectText = '';
  let finished = false;

  async function* consume(chunk) {
    let text = chunk;
    if (!foundArray) {
      prefix += text;
      const match = /"data"\s*:\s*\[/.exec(prefix);
      if (!match) {
        if (prefix.length > 4 * 1024 * 1024) throw new Error('V JSON nebylo v prvních 4 MB nalezeno pole „data“.');
        return;
      }
      const version = /"verze"\s*:\s*"([^"]+)"/.exec(prefix);
      if (!version) throw new Error('JSON neobsahuje identifikaci verze schématu ISVZ.');
      if (version[1] !== '2.10.2') throw new Error('Nepodporovaná verze schématu ISVZ: ' + version[1] + '. Import je ověřen pro verzi 2.10.2.');
      foundArray = true;
      text = prefix.slice(match.index + match[0].length);
      prefix = '';
    }
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (!inObject) {
        if (c === ']') { finished = true; return; }
        if (c === '{') { inObject = true; depth = 1; objectText = '{'; quoted = false; escaped = false; }
        continue;
      }
      objectText += c;
      if (quoted) {
        if (escaped) escaped = false;
        else if (c === '\\') escaped = true;
        else if (c === '"') quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === '{' || c === '[') depth++;
      else if (c === '}' || c === ']') depth--;
      if (depth === 0) {
        let record;
        try { record = JSON.parse(objectText); }
        catch (error) { throw new Error('JSON záznam nelze přečíst: ' + error.message); }
        inObject = false;
        objectText = '';
        yield record;
      }
    }
  }

  try {
    while (!finished) {
      const { value, done } = await reader.read();
      if (done) break;
      const decoded = decoder.decode(value, { stream: true });
      yield* consume(decoded);
    }
    const tail = decoder.decode();
    if (tail && !finished) yield* consume(tail);
    if (!foundArray) throw new Error('JSON neobsahuje očekávané pole „data“.');
    if (!finished) throw new Error('JSON je neúplný – pole „data“ není uzavřené.');
    if (inObject) throw new Error('JSON je neúplný – poslední záznam není uzavřen.');
  } finally {
    reader.releaseLock();
  }
}

self.onmessage = async event => {
  const file = event.data && event.data.file;
  if (!file) return;
  try {
    if (file.size > MAX_ARCHIVE_BYTES) throw new Error('ZIP překračuje limit 512 MB.');
    if (typeof DecompressionStream === 'undefined') throw new Error('Tento prohlížeč nepodporuje bezpečné streamované rozbalení ZIP. Aktualizujte iOS/Safari.');
    const { entry, dataOffset } = await findZipEntry(file);
    const compressed = file.slice(dataOffset, dataOffset + entry.compressedSize);
    const source = compressed.stream();
    const stream = entry.method === 8 ? source.pipeThrough(new DecompressionStream('deflate-raw')) : source;
    let batch = [];
    let count = 0;
    let matchedRecords = 0;
    let matchedParts = 0;
    for await (const record of jsonObjects(stream)) {
      count++;
      const vz = record && record.verejna_zakazka;
      if (count === 1 && (!vz || typeof vz !== 'object')) throw new Error('JSON neodpovídá schématu ISVZ VZ: chybí kořenové pole „verejna_zakazka“.');
      if (vz && typeof vz === 'object') {
        const parentSubject = vz.predmet || {};
        const parentCodes = [parentSubject.hlavni_kod_CPV, ...(Array.isArray(parentSubject.vedlejsi_kod_CPV) ? parentSubject.vedlejsi_kod_CPV : [])];
        const parentRelevant = parentCodes.some(code => /^(7730|7731|7734|7721)/.test(String(code || '')));
        const parts = Array.isArray(vz.casti_verejne_zakazky) && vz.casti_verejne_zakazky.length ? vz.casti_verejne_zakazky : [null];
        let relevantParts = 0;
        for (const part of parts) {
          const subject = (part && part.predmet) || parentSubject;
          const codes = [subject.hlavni_kod_CPV, ...(Array.isArray(subject.vedlejsi_kod_CPV) ? subject.vedlejsi_kod_CPV : [])];
          if (parentRelevant || codes.some(code => /^(7730|7731|7734|7721)/.test(String(code || '')))) relevantParts++;
        }
        if (relevantParts) {
          batch.push(record);
          matchedRecords++;
          matchedParts += relevantParts;
        }
      }
      if (batch.length >= BATCH_SIZE) {
        self.postMessage({ type: 'batch', records: batch, count });
        batch = [];
      }
      if (count % 1000 === 0) self.postMessage({ type: 'progress', count, matchedRecords, matchedParts, compressedBytes: entry.compressedSize, fileBytes: file.size });
    }
    if (batch.length) self.postMessage({ type: 'batch', records: batch, count });
    self.postMessage({ type: 'done', count, matchedRecords, matchedParts, fileName: entry.name, uncompressedBytes: entry.uncompressedSize });
  } catch (error) {
    self.postMessage({ type: 'error', message: error && error.message ? error.message : String(error) });
  }
};
