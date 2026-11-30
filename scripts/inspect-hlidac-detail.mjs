const ENDPOINT = 'https://mcp.api.hlidacstatu.cz';
const token = process.env.HLIDAC_STATU_API_TOKEN;
const tenderId = process.env.IPP_DETAIL_TENDER_ID || 'f43f8ae6-9133-4141-8971-70770b816601';
if (!token) throw new Error('Chybí GitHub Actions secret HLIDAC_STATU_API_TOKEN.');
const headers = {
  authorization: `Bearer ${token}`,
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream'
};
function parseBody(body) {
  const trimmed = body.trim();
  if (!trimmed) return null;
  const data = trimmed.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
  return JSON.parse(data || trimmed);
}
async function rpc(payload, extra = {}) {
  const response = await fetch(ENDPOINT, {
    method: 'POST', headers: { ...headers, ...extra },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(45000)
  });
  const body = await response.text();
  if (!response.ok) {
    const safe = body.replaceAll(token, '[REDACTED]').replace(/[\r\n\t]+/g, ' ').slice(0, 900);
    throw new Error(`MCP HTTP ${response.status}: ${safe}`);
  }
  return { response, data: parseBody(body) };
}
const init = await rpc({
  jsonrpc: '2.0', id: 1, method: 'initialize',
  params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'ipp-detail-inspector', version: '1.0.0' } }
});
if (init.data?.error) throw new Error(init.data.error.message || 'MCP initialize selhal.');
const protocol = init.data?.result?.protocolVersion;
const session = init.response.headers.get('mcp-session-id');
if (!protocol || !session) throw new Error('MCP initialize nevrátil platnou relaci.');
const sessionHeaders = { 'mcp-session-id': session, 'mcp-protocol-version': protocol };
const ready = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, sessionHeaders);
if (ready.data?.error) throw new Error(ready.data.error.message || 'MCP initialized selhal.');
const listed = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, sessionHeaders);
const detailTool = listed.data?.result?.tools?.find(tool => tool.name === 'get_public_tender_detail');
if (!detailTool) throw new Error('MCP server nepublikuje get_public_tender_detail.');
const props = detailTool.inputSchema?.properties || {};
if (!props.public_tender_id) throw new Error('Detailový nástroj nemá očekávaný parametr public_tender_id.');
console.log('Detail schema:', JSON.stringify(detailTool.inputSchema));
console.log('Načítám právě jeden detail; ID:', tenderId);
const called = await rpc({
  jsonrpc: '2.0', id: 3, method: 'tools/call',
  params: { name: 'get_public_tender_detail', arguments: { public_tender_id: tenderId, include_documents_content: false } }
}, sessionHeaders);
if (called.data?.error) throw new Error(called.data.error.message || 'Detailový požadavek selhal.');
const result = called.data?.result;
if (!result || result.isError) throw new Error('Detailový nástroj vrátil chybu.');
let payload = result.structuredContent ?? result.content ?? result;
if (Array.isArray(payload)) {
  const item = payload.find(x => typeof x?.text === 'string');
  if (item) { try { payload = JSON.parse(item.text); } catch { payload = item.text; } }
}
if (typeof payload === 'string') { try { payload = JSON.parse(payload); } catch {} }
if (!payload || typeof payload !== 'object') throw new Error('Detail má neočekávaný formát.');
function inventory(value, path = '$', out = [], depth = 0) {
  if (depth > 6 || value == null) return out;
  if (Array.isArray(value)) {
    out.push({ path, type: 'array', length: value.length });
    if (value.length) inventory(value[0], path + '[0]', out, depth + 1);
    return out;
  }
  if (typeof value !== 'object') {
    out.push({ path, type: typeof value, sample: String(value).slice(0, 180) });
    return out;
  }
  for (const [key, child] of Object.entries(value)) {
    const next = path + '.' + key;
    if (child && typeof child === 'object') inventory(child, next, out, depth + 1);
    else out.push({ path: next, type: typeof child, sample: child == null ? null : String(child).slice(0, 180) });
  }
  return out;
}
const fields = inventory(payload).slice(0, 250);
console.log('Detail response field inventory:', JSON.stringify(fields, null, 2));
console.log('Detail inspection completed; no production feed was modified.');
