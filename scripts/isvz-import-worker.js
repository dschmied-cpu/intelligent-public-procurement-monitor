'use strict';

const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const MAX_JSON_BYTES = 1024 * 1024 * 1024;
const BATCH_SIZE = 150;
const REMOTE_SEGMENT_BYTES = 4 * 1024 * 1024;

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



async function findZipEntryRemote(url) {
  const controller = new AbortController();
  activeWorkerAbort = controller;
  let validator = null;
  let size = 0;
  let fileName = 'ISVZ ZIP';
  const parseContentRange = response => {
    const value = response.headers.get('content-range') || '';
    const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(value);
    if (!match) throw new Error('ISVZ proxy nevrátil platnou hlavičku Content-Range.');
    return { start: Number(match[1]), end: Number(match[2]), total: Number(match[3]) };
  };
  const fetchSegment = async init => {
    const segmentController = new AbortController();
    const abortFromWorker = () => segmentController.abort();
    controller.signal.addEventListener('abort', abortFromWorker, { once: true });
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; segmentController.abort(); }, 25000);
    try {
      return await fetch(url, { ...init, signal: segmentController.signal });
    } catch (error) {
      if (controller.signal.aborted || (error && error.name === 'AbortError' && workerCancelled)) {
        throw new Error('Import byl zrušen.');
      }
      if (timedOut) throw new Error('ISVZ segment neodpověděl do 25 sekund. Import lze bezpečně opakovat.');
      throw error;
    } finally {
      clearTimeout(timeout);
      // Keep the worker-cancel link alive while the response body is being streamed.
    }
  };
  const limitStreamBuffer = body => {
    const reader = body.getReader();
    return new ReadableStream({
      async pull(streamController) {
        let timeout;
        try {
          const result = await Promise.race([
            reader.read(),
            new Promise((_, reject) => {
              timeout = setTimeout(() => reject(new Error('Čtení segmentu ISVZ se na 30 sekund zastavilo. Import lze bezpečně opakovat.')), 30000);
            })
          ]);
          if (result.done) streamController.close();
          else streamController.enqueue(result.value);
        } catch (error) {
          await reader.cancel(error).catch(() => {});
          streamController.error(error);
        } finally {
          clearTimeout(timeout);
        }
      },
      cancel(reason) { return reader.cancel(reason); }
    }, { highWaterMark: 1 });
  };
  const readSegmentBytes = async body => {
    const reader = limitStreamBuffer(body).getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        chunks.push(result.value);
        total += result.value.byteLength;
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes.buffer;
  };
  const requestRange = async (start, end, stream = false) => {
    const headers = { Range: 'bytes=' + start + '-' + end };
    if (validator) headers['If-Range'] = validator.value;
    let response;
    try {
      response = await fetchSegment({ method: 'GET', headers, cache: 'no-store' });
    } catch (error) {
      if (error && error.message === 'Import byl zrušen.') throw error;
      throw new Error(error && error.message ? error.message : 'Spojení s ISVZ se přerušilo. Import lze bezpečně opakovat; již uložené záznamy se nezdvojí.');
    }
    if (response.status === 416) throw new Error('ISVZ odmítl požadovaný rozsah (HTTP 416). Archiv mohl být změněn nebo je neúplný. Spusťte import znovu.');
    if (response.status === 200) throw new Error(validator ? 'Archiv ISVZ se během stahování změnil (If-Range vrátil celý soubor). Import byl bezpečně zastaven.' : 'Proxy nebo server ISVZ nepodporuje požadované HTTP Range. Celý ZIP nebude stahován do paměti.');
    if (response.status !== 206) throw new Error('ISVZ Range požadavek selhal: HTTP ' + response.status + '.');
    const range = parseContentRange(response);
    if (range.start !== start || range.end !== end || range.total !== size) {
      throw new Error('Archiv ISVZ se během stahování změnil nebo proxy vrátila jiný rozsah. Import byl zastaven.');
    }
    if (validator) {
      const current = response.headers.get(validator.name);
      if (current && current !== validator.value) throw new Error('Archiv ISVZ se během stahování změnil. Import byl zastaven.');
    }
    if (stream) {
      if (!response.body) throw new Error('Prohlížeč neposkytl stream odpovědi ISVZ.');
      return limitStreamBuffer(response.body);
    }
    const bytes = await readSegmentBytes(response.body);
    if (bytes.byteLength !== end - start + 1) throw new Error('ISVZ vrátil neúplný datový rozsah.');
    return bytes;
  };

  let probe;
  try {
    probe = await fetchSegment({ method: 'GET', headers: { Range: 'bytes=0-0' }, cache: 'no-store' });
  } catch (error) {
    throw new Error('Nelze navázat spojení s ISVZ: ' + (error?.message || String(error)));
  }
  if (probe.status === 416) throw new Error('ISVZ vrátil HTTP 416 již při ověření archivu. Archiv není dostupný.');
  if (probe.status !== 206) throw new Error('ISVZ proxy nepodporuje Range (očekáváno HTTP 206, obdrženo ' + probe.status + ').');
  const firstRange = parseContentRange(probe);
  if (firstRange.start !== 0 || firstRange.end !== 0 || firstRange.total < 22 || firstRange.total > MAX_ARCHIVE_BYTES) {
    throw new Error('Velikost archivu ISVZ je neplatná nebo překračuje limit 512 MB.');
  }
  size = firstRange.total;
  const etag = probe.headers.get('etag');
  const modified = probe.headers.get('last-modified');
  if (etag) validator = { name: 'etag', value: etag };
  else if (modified) validator = { name: 'last-modified', value: modified };
  const archiveName = probe.headers.get('x-archive-name') || '';
  const disposition = probe.headers.get('content-disposition') || '';
  const fileMatch = /filename="?([^";]+)"?/i.exec(disposition);
  if (archiveName) fileName = archiveName;
  else if (fileMatch) fileName = fileMatch[1];
  await readSegmentBytes(probe.body);

  const tailStart = Math.max(0, size - 65557);
  const tailBuffer = await requestRange(tailStart, size - 1);
  const tailView = new DataView(tailBuffer);
  let eocd = -1;
  for (let i = tailView.byteLength - 22; i >= 0; i--) {
    if (tailView.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Archiv ISVZ není platný ZIP (chybí centrální adresář).');
  const disk = tailView.getUint16(eocd + 4, true);
  const centralDisk = tailView.getUint16(eocd + 6, true);
  const diskCount = tailView.getUint16(eocd + 8, true);
  const count = tailView.getUint16(eocd + 10, true);
  const centralSize = tailView.getUint32(eocd + 12, true);
  const centralOffset = tailView.getUint32(eocd + 16, true);
  if (disk === 0xffff || centralDisk === 0xffff || diskCount === 0xffff || count === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new Error('Archiv ISVZ používá ZIP64, který tato verze importu nepodporuje. Použijte oficiální portál a ruční import ZIP.');
  }
  if (disk !== 0 || centralDisk !== 0 || diskCount !== count) throw new Error('Vícedílné ZIP archivy nejsou podporovány.');
  if (!count || centralSize > 64 * 1024 * 1024 || centralOffset + centralSize > size) throw new Error('Centrální adresář ZIP je neplatný nebo příliš velký.');
  const centralBuffer = await requestRange(centralOffset, centralOffset + centralSize - 1);
  const view = new DataView(centralBuffer);
  const decoder = new TextDecoder('utf-8');
  const jsonEntries = [];
  let offset = 0;
  for (let i = 0; i < count; i++) {
    if (offset + 46 > view.byteLength || view.getUint32(offset, true) !== 0x02014b50) throw new Error('ZIP obsahuje neplatný centrální adresář.');
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    if (offset + 46 + nameLength + extraLength + commentLength > view.byteLength) throw new Error('Centrální adresář ZIP je uříznutý.');
    const name = decoder.decode(new Uint8Array(centralBuffer, offset + 46, nameLength));
    if (!name.endsWith('/') && /\.json$/i.test(name)) jsonEntries.push({ name, flags, method, compressedSize, uncompressedSize, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  if (jsonEntries.length !== 1) throw new Error('Archiv musí obsahovat právě jeden JSON soubor. Nalezeno: ' + jsonEntries.length + '.');
  const entry = jsonEntries[0];
  if (entry.flags & 1) throw new Error('Šifrované ZIP archivy nejsou podporovány.');
  if (![0, 8].includes(entry.method)) throw new Error('Nepodporovaná ZIP komprese: ' + entry.method + '.');
  if ([entry.compressedSize, entry.uncompressedSize, entry.localOffset].includes(0xffffffff)) throw new Error('Archiv ISVZ používá ZIP64, který tato verze importu nepodporuje.');
  if (entry.uncompressedSize > MAX_JSON_BYTES || entry.localOffset + 30 > size) throw new Error('Rozbalený JSON překračuje limit nebo má neplatný offset.');
  const localHeader = new DataView(await requestRange(entry.localOffset, entry.localOffset + 29));
  if (localHeader.getUint32(0, true) !== 0x04034b50) throw new Error('ZIP lokální hlavička je poškozená.');
  const dataOffset = entry.localOffset + 30 + localHeader.getUint16(26, true) + localHeader.getUint16(28, true);
  if (dataOffset + entry.compressedSize > size) throw new Error('ZIP obsahuje neúplná komprimovaná data.');
  return {
    entry, dataOffset, fileSize: size, fileName,
    async openDataStream() {
      const finalOffset = dataOffset + entry.compressedSize - 1;
      let nextOffset = dataOffset;
      let segmentEnd = -1;
      let segmentReader = null;
      return new ReadableStream({
        async pull(streamController) {
          try {
            while (true) {
              if (!segmentReader) {
                if (nextOffset > finalOffset) {
                  streamController.close();
                  return;
                }
                segmentEnd = Math.min(nextOffset + REMOTE_SEGMENT_BYTES - 1, finalOffset);
                const segment = await requestRange(nextOffset, segmentEnd, true);
                segmentReader = segment.getReader();
              }
              const result = await segmentReader.read();
              if (result.done) {
                segmentReader = null;
                nextOffset = segmentEnd + 1;
                continue;
              }
              streamController.enqueue(result.value);
              return;
            }
          } catch (error) {
            streamController.error(error);
          }
        },
        async cancel(reason) {
          if (segmentReader) await segmentReader.cancel(reason);
        }
      }, { highWaterMark: 1 });
    }
  };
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

let activeWorkerAbort = null;
let workerCancelled = false;
let requireBatchAck = false;
let pendingBatchAckResolve = null;

async function emitBatch(records, count, matchedRecords, matchedParts) {
  self.postMessage({ type: 'batch', records, count, matchedRecords, matchedParts });
  if (!requireBatchAck) return;
  const accepted = await new Promise(resolve => { pendingBatchAckResolve = resolve; });
  pendingBatchAckResolve = null;
  if (!accepted || workerCancelled) throw new Error('Import byl zrušen nebo dávka nebyla bezpečně uložena.');
}

self.onmessage = async event => {
  const payload = event.data || {};
  if (payload.type === 'ack') {
    pendingBatchAckResolve?.(true);
    return;
  }
  if (payload.type === 'cancel') {
    workerCancelled = true;
    activeWorkerAbort?.abort();
    pendingBatchAckResolve?.(false);
    return;
  }
  const file = payload.file;
  const remoteUrl = payload.url;
  if (!file && !remoteUrl) return;
  workerCancelled = false;
  requireBatchAck = Boolean(payload.requireBatchAck);
  try {
    if (typeof DecompressionStream === 'undefined') throw new Error('Tento prohlížeč nepodporuje bezpečné streamované rozbalení ZIP. Aktualizujte iOS/Safari.');
    let entry, dataOffset, fileName, fileSize, compressed;
    if (remoteUrl) {
      const remote = await findZipEntryRemote(remoteUrl);
      entry = remote.entry;
      dataOffset = remote.dataOffset;
      fileName = remote.fileName;
      fileSize = remote.fileSize;
      compressed = await remote.openDataStream();
    } else {
      if (file.size > MAX_ARCHIVE_BYTES) throw new Error('ZIP překračuje limit 512 MB.');
      const local = await findZipEntry(file);
      entry = local.entry;
      dataOffset = local.dataOffset;
      fileName = file.name || entry.name;
      fileSize = file.size;
      compressed = file.slice(dataOffset, dataOffset + entry.compressedSize).stream();
    }
    if (workerCancelled) throw new Error('Import byl zrušen.');
    self.postMessage({ type: 'archive', fileName });
    const stream = entry.method === 8 ? compressed.pipeThrough(new DecompressionStream('deflate-raw')) : compressed;
    let batch = [];
    let count = 0;
    let matchedRecords = 0;
    let matchedParts = 0;
    for await (const record of jsonObjects(stream)) {
      if (workerCancelled) throw new Error('Import byl zrušen.');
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
        await emitBatch(batch, count, matchedRecords, matchedParts);
        batch = [];
      }
      if (count % 1000 === 0) self.postMessage({ type: 'progress', count, matchedRecords, matchedParts, compressedBytes: entry.compressedSize, fileBytes: fileSize });
    }
    if (batch.length) await emitBatch(batch, count, matchedRecords, matchedParts);
    self.postMessage({ type: 'done', count, matchedRecords, matchedParts, fileName, uncompressedBytes: entry.uncompressedSize, compressedBytes: entry.compressedSize, fileBytes: fileSize });
  } catch (error) {
    self.postMessage({ type: 'error', message: workerCancelled ? 'Import byl zrušen. Již uložené dávky zůstávají zachovány.' : (error && error.message ? error.message : String(error)) });
  }
};
