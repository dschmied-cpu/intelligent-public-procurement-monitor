const endpoint = 'https://mcp.api.hlidacstatu.cz';
const token = process.env.HLIDAC_STATU_API_TOKEN;
if (!token) throw new Error('Chybí GitHub Actions secret HLIDAC_STATU_API_TOKEN.');

const response = await fetch(endpoint, {
  method: 'POST',
  headers: {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream'
  },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
});
const body = await response.text();
if (!response.ok) {
  throw new Error(`Hlídač státu MCP vrátil HTTP ${response.status}. Zkontrolujte secret, aktivaci API klíče a kvótu. Tělo odpovědi nebylo vypsáno kvůli bezpečnosti.`);
}
let payload;
try {
  if (body.trim().startsWith('data:')) {
    const data = body.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
    payload = JSON.parse(data);
  } else {
    payload = JSON.parse(body);
  }
} catch {
  throw new Error('MCP odpověď není platný JSON/JSON-RPC. Obsah odpovědi nebyl vypsán.');
}
if (payload.error) throw new Error(`MCP JSON-RPC chyba: ${payload.error.message || 'neznámá chyba'}`);
const tools = payload.result?.tools;
if (!Array.isArray(tools)) throw new Error('Odpověď tools/list neobsahuje očekávané pole result.tools.');
const target = tools.find(tool => tool.name === 'search_public_tenders');
if (!target) throw new Error('MCP server nepublikuje nástroj search_public_tenders.');
console.log('MCP autentizace a tools/list: OK');
console.log('Nalezen nástroj:', target.name);
console.log('Popis:', target.description || '(bez popisu)');
console.log('Vstupní schéma:');
console.log(JSON.stringify(target.inputSchema || {}, null, 2));
