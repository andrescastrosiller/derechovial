// Prueba de humo: arranca el servidor HTTP, se conecta como cliente MCP y verifica respuestas conocidas.
import { spawn } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const PORT = 3999;
// node --import tsx funciona igual en Windows, macOS y Linux (spawn('npx') falla en Windows).
const srv = spawn(process.execPath, ['--import', 'tsx', 'src/http.ts'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'pipe' });
await new Promise<void>(r => srv.stdout.on('data', d => String(d).includes('/mcp') && r()));

const client = new Client({ name: 'prueba', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${PORT}/mcp`)));
let fails = 0;
const check = (name: string, ok: boolean, info = '') => { console.log(`${ok ? 'OK  ' : 'FALLA'} ${name} ${info}`); if (!ok) fails++; };

const tools = (await client.listTools()).tools.map(t => t.name);
check('lista de herramientas', ['buscar_en_reglamento', 'leer_articulo', 'calcular_multa', 'fuente_y_vigencia'].every(t => tools.includes(t)), tools.join(','));
check('instrucciones del servidor', (client.getInstructions() ?? '').includes('cita el artículo'));

const casos: [string, string][] = [
  ['retener licencia de conducir tarjeta de circulación placa otra entidad', '62'],
  ['alcohol en aire espirado miligramos por litro', '50'],
  ['remisión de vehículos al depósito', '67'],
  ['teléfono celular vehículo en movimiento', '38'],
  ['descuento 50% pago de la multa treinta días', '62'],
  ['agente se identificará con su nombre y número de placa infracción', '59'],
  ['límite de velocidad vías primarias kilómetros por hora', '9'],
  ['póliza de seguro de responsabilidad civil', '46'],
  ['recurso de inconformidad Tribunal de Justicia Administrativa', '69'],
  ['denunciar Asuntos Internos agentes', '70'],
];
for (const [q, art] of casos) {
  const r = await client.callTool({ name: 'buscar_en_reglamento', arguments: { consulta: q, max_resultados: 3 } });
  const body = JSON.parse((r.content as { text: string }[])[0].text);
  const arts = body.resultados.map((x: { articulo: string }) => x.articulo);
  check(`buscar "${q}"`, arts.includes(art), `→ ${arts.join(', ')} (esperado ${art})`);
}

const a = await client.callTool({ name: 'leer_articulo', arguments: { numero: 'Artículo 70' } });
check('leer artículo 70', (a.content as { text: string }[])[0].text.includes('Asuntos Internos'));
const bad = await client.callTool({ name: 'leer_articulo', arguments: { numero: '999' } });
check('artículo inexistente marca error', bad.isError === true);
const m = await client.callTool({ name: 'calcular_multa', arguments: { veces_uma: [10, 15, 20] } });
check('calcular multa', (m.content as { text: string }[])[0].text.includes('1,173.10'));

await client.close(); srv.kill();
console.log(fails ? `${fails} pruebas fallaron` : 'Todas las pruebas pasaron');
process.exit(fails ? 1 : 0);
