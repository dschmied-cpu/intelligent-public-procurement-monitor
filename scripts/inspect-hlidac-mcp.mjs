const endpoint = 'https://mcp.api.hlidacstatu.cz';
const token = process.env.HLIDAC_STATU_API_TOKEN;
if (!token) throw new Error('Chybí GitHub Actions secret HLIDAC_STATU_API_TOKEN.');

const response = await fetch(endpoint, {
  method: 'POST',
  headers: {
    authorization: \`Bearer \${token}\`,
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream'
  },
  // Keep the request identical to the official curl example in the Hlídač státu docs.
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
});
const body = await response.text();

if (!response.ok) {
  // Show enough server diagnostics to identify the cause, while never exposing credentials.
  const safeBody = body
    .replaceAll(token, '[REDACTED]')
    .replace(/(Bearer|Token)\s+[^\s"'<>]+/gi, '$1 [REDACTED]')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 1200);
  const contentType = response.headers.get('content-type') || '(neuveden)';
  throw new Error(
    \`Hlídač státu MCP vrátil HTTP \${response.status}; Content-Type: \${contentType}; odpověď serveru: \${safeBody || '(prázdná odpověď)'}\`
  );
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
  throw new Error('MCP odpověď není platný JSON/JSON-RPC. Obsah úspěšné odpovědi nebyl vypsán.');
}
if (payload.error) throw new Error(\`MCP JSON-RPC chyba: \${payload.error.message || 'neznámá chyba'}\`);
const tools = payload.result?.tools;
if (!Array.isArray(tools)) throw new Error('Odpověď tools/list neobsahuje očekávané pole result.tools.');
const target = tools.find(tool => tool.name === 'search_public_tenders');
if (!target) throw new Error('MCP server nepublikuje nástroj search_public_tenders.');
console.log('MCP autentizace a tools/list: OK');
console.log('Nalezen nástroj:', target.name);
console.log('Popis:', target.description || '(bez popisu)');
console.log('Vstupní schéma:');
console.log(JSON.stringify(target.inputSchema || {}, null, 2));
