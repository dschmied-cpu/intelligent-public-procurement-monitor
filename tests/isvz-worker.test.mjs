import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const workerSource = await readFile(new URL('../scripts/isvz-import-worker.js', import.meta.url), 'utf8');

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeStoredZip(name, content) {
  const encoder = new TextEncoder();
  const filename = encoder.encode(name);
  const data = encoder.encode(content);
  const crc = crc32(data);
  const local = new Uint8Array(30 + filename.length + data.length);
  const lv = new DataView(local.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(4, 20, true);
  lv.setUint16(6, 0, true);
  lv.setUint16(8, 0, true);
  lv.setUint32(14, crc, true);
  lv.setUint32(18, data.length, true);
  lv.setUint32(22, data.length, true);
  lv.setUint16(26, filename.length, true);
  local.set(filename, 30);
  local.set(data, 30 + filename.length);

  const central = new Uint8Array(46 + filename.length);
  const cv = new DataView(central.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(4, 20, true);
  cv.setUint16(6, 20, true);
  cv.setUint16(8, 0, true);
  cv.setUint16(10, 0, true);
  cv.setUint32(16, crc, true);
  cv.setUint32(20, data.length, true);
  cv.setUint32(24, data.length, true);
  cv.setUint16(28, filename.length, true);
  central.set(filename, 46);

  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, central.length, true);
  ev.setUint32(16, local.length, true);

  const zip = new Uint8Array(local.length + central.length + end.length);
  zip.set(local, 0);
  zip.set(central, local.length);
  zip.set(end, local.length + central.length);
  const blob = new Blob([zip]);
  Object.defineProperty(blob, 'name', { value: 'fixture.zip' });
  return blob;
}

async function runWorker(file) {
  const messages = [];
  const self = { postMessage(message) { messages.push(message); } };
  const context = {
    self, Blob, TextDecoder, DataView, Uint8Array, ArrayBuffer,
    DecompressionStream, TextEncoder, Promise, Error, RegExp, String,
    Math, Number, Object, Array
  };
  vm.runInNewContext(workerSource, context, { filename: 'isvz-import-worker.js' });
  await self.onmessage({ data: { file } });
  return messages;
}

test('ISVZ worker reads a real stored ZIP and emits matching records in batches', async () => {
  const json = JSON.stringify({
    verze: '2.10.2',
    data: [
      { verejna_zakazka: { predmet: { hlavni_kod_CPV: '77310000-6' }, casti_verejne_zakazky: [] } },
      { verejna_zakazka: { predmet: { hlavni_kod_CPV: '45110000-1' }, casti_verejne_zakazky: [] } }
    ]
  });
  const messages = await runWorker(makeStoredZip('data.json', json));
  assert.equal(messages.at(-1).type, 'done');
  assert.equal(messages.at(-1).count, 2);
  assert.equal(messages.at(-1).matchedRecords, 1);
  const batches = messages.filter(message => message.type === 'batch');
  assert.equal(batches.length, 1);
  assert.equal(batches[0].records.length, 1);
  assert.equal(batches[0].records[0].verejna_zakazka.predmet.hlavni_kod_CPV, '77310000-6');
});

test('ISVZ worker rejects an unsupported schema version without emitting records', async () => {
  const json = JSON.stringify({ verze: '9.9.9', data: [] });
  const messages = await runWorker(makeStoredZip('data.json', json));
  assert.equal(messages.at(-1).type, 'error');
  assert.match(messages.at(-1).message, /Nepodporovaná verze schématu ISVZ/);
  assert.equal(messages.filter(message => message.type === 'batch').length, 0);
});

test('ISVZ worker rejects ZIP files without a JSON payload', async () => {
  const messages = await runWorker(makeStoredZip('readme.txt', 'not json'));
  assert.equal(messages.at(-1).type, 'error');
  assert.match(messages.at(-1).message, /právě jeden JSON soubor/);
});

test('ISVZ worker preserves every matching record across batch boundaries and reports progress', async () => {
  const record = {
    verejna_zakazka: {
      predmet: { hlavni_kod_CPV: '77310000-6' },
      casti_verejne_zakazky: []
    }
  };
  const total = 1001;
  const json = JSON.stringify({
    verze: '2.10.2',
    data: Array.from({ length: total }, () => record)
  });
  const messages = await runWorker(makeStoredZip('data.json', json));
  const batches = messages.filter(message => message.type === 'batch');
  const progress = messages.filter(message => message.type === 'progress');

  assert.equal(messages.at(-1).type, 'done');
  assert.equal(messages.at(-1).count, total);
  assert.equal(messages.at(-1).matchedRecords, total);
  assert.equal(batches.length, 7);
  assert.deepEqual(batches.map(batch => batch.records.length), [150, 150, 150, 150, 150, 150, 101]);
  assert.equal(batches.reduce((sum, batch) => sum + batch.records.length, 0), total);
  assert.equal(progress.length, 1);
  assert.equal(progress[0].count, 1000);
  assert.equal(progress[0].matchedRecords, 1000);
});
