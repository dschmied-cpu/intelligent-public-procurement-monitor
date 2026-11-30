const endpoint = 'https://mcp.api.hlidacstatu.cz';
const token = process.env.HLIDAC_STATU_API_TOKEN;
if (!token) throw new Error('Chybí GitHub Actions secret HLIDAC_STATU_API_TOKEN.');

const baseHeaders = {
  authorization: `Bearer ${token}`,
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream'
};

function parseRpcBody(body) {
  const trimmed = body.trim();
  if (!trimmed) return null;
  if (trimmed.split(/\r?\n/).some(line => line.startsWith('data:'))) {
    const data = trimmed.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
    return JSON.parse(data);
  }
  return JSON.parse(trimmed);
}

function safeErrorBody(body) {
  return body
    .replaceAll(token, '[REDACTED]')
    .replace(/(Bearer|Token)\s+[^\s"'<>]+/gi, '$1 [REDACTED]')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 1200);
}

async function postRpc(payload, extraHeaders = {}) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { ...baseHeaders, ...extraHeaders },
    body: JSON.stringify(payload)
  });
  const body = await response.text();
  if (!response.ok) {
    const contentType = response.headers.get('content-type') || '(neuveden)';
    throw new Error(`Hlídač státu MCP vrátil HTTP ${response.status}; Content-Type: ${contentType}; odpověď serveru: ${safeErrorBody(body) || '(prázdná odpověď)'}`);
  }
  return { response, body, payload: parseRpcBody(body) };
}

// MCP Streamable HTTP requires an initialize handshake before tools/list.
const initialized = await postRpc({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'ipp-mcp-discovery', version: '1.0.0' }
  }
});
if (initialized.payload?.error) {
  throw new Error(`MCP initialize chyba: ${initialized.payload.error.message || 'neznámá chyba'}`);
}
const negotiatedVersion = initialized.payload?.result?.protocolVersion;
if (!negotiatedVersion) throw new Error('MCP initialize nevrátil result.protocolVersion.');
const sessionId = initialized.response.headers.get('mcp-session-id');
if (!sessionId) throw new Error('MCP initialize nevrátil hlavičku Mcp-Session-Id; server vyžaduje stavovou relaci.');
const sessionHeaders = {
  'mcp-session-id': sessionId,
  'mcp-protocol-version': negotiatedVersion
};

// Complete the MCP initialization lifecycle before making regular requests.
const ready = await postRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, sessionHeaders);
if (ready.payload?.error) {
  throw new Error(`MCP initialized notifikace chyba: ${ready.payload.error.message || 'neznámá chyba'}`);
}

const listed = await postRpc({
  jsonrpc: '2.0',
  id: 2,
  method: 'tools/list'
}, sessionHeaders);
if (listed.payload?.error) {
  throw new Error(`MCP tools/list chyba: ${listed.payload.error.message || 'neznámá chyba'}`);
}
const tools = listed.payload?.result?.tools;
if (!Array.isArray(tools)) throw new Error('Odpověď tools/list neobsahuje očekávané pole result.tools.');
const searchTool = tools.find(tool => tool.name === 'search_public_tenders');
const detailTool = tools.find(tool => tool.name === 'get_public_tender_detail');
if (!searchTool) throw new Error('MCP server nepublikuje nástroj search_public_tenders.');
if (!detailTool) throw new Error('MCP server nepublikuje nástroj get_public_tender_detail.');
console.log('MCP autentizace, initialize a tools/list: OK');
console.log('Vyjednaná verze protokolu:', negotiatedVersion);
console.log('Stavová relace:', 'OK (ID nezobrazeno)');
for (const tool of [searchTool, detailTool]) {
  console.log(`Nalezen nástroj: ${tool.name}`);
  console.log('Popis:', tool.description || '(bez popisu)');
  console.log('Vstupní schéma:');
  console.log(JSON.stringify(tool.inputSchema || {}, null, 2));
}
