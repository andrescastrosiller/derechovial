// Prueba del chat con un cliente de Claude simulado (sin costo): valida la solicitud y el flujo SSE.
process.env.NO_LISTEN = '1';
// La app compilada (cd web; npm run build) para la prueba "sirve la app".
process.env.STATIC_DIR ??= '../web/dist';
const { servidor } = await import('../src/http.js');
const { usarCliente, usarFetchGemini } = await import('../src/chat.js');
process.env.AI_PROVIDER = 'claude';
process.env.CONTEXTO = 'completo';
const { SISTEMA } = await import('../src/prompt.js');
const { usarFetchEmbeddings } = await import('../src/semantica.js');
// Sin red en las pruebas: los embeddings fallan y el chat debe seguir con la búsqueda por palabras.
usarFetchEmbeddings((async () => new Response('{}', { status: 503 })) as any);

let recibido: any;
usarCliente({ beta: { messages: { stream: (params: any) => {
  recibido = params;
  const eventos = ['**Qué hacer ahora**\n', '- Mantén la calma (Art. 59, fr. II).'].map(t => ({ type: 'content_block_delta', delta: { type: 'text_delta', text: t } }));
  return { abort() {}, async *[Symbol.asyncIterator]() { yield* eventos; }, finalMessage: async () => ({ stop_reason: 'end_turn' }) };
} } } } as any);

await new Promise<void>(r => servidor.listen(3998, r));
let fails = 0;
const check = (n: string, ok: boolean, info = '') => { console.log(`${ok ? 'OK  ' : 'FALLA'} ${n} ${info}`); if (!ok) fails++; };

const r = await fetch('http://localhost:3998/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'Me detuvo un agente' }] }) });
const body = await r.text();
check('responde como stream', r.headers.get('content-type')?.startsWith('text/event-stream') ?? false);
check('envía el texto en partes', body.includes('Qué hacer ahora') && body.includes('"fin":true'));
check('modelo', recibido.model === 'claude-opus-5-5', recibido.model);
check('reglamento completo en el sistema', (SISTEMA.reglamento.match(/<articulo /g) ?? []).length === 70, `≈${Math.round(SISTEMA.reglamento.length / 3.6 / 1000)}K tokens`);
check('caché en el bloque del reglamento', recibido.system[1].cache_control?.type === 'ephemeral');
check('respaldo ante rechazos', recibido.fallbacks === 'default' && recibido.betas.includes('server-side-fallback-2026-07-01'));

// Gemini (proveedor por defecto) con una respuesta SSE simulada.
delete process.env.AI_PROVIDER;
process.env.GEMINI_API_KEY = 'prueba';
let gUrl = '', gBody: any;
const sse = (o: object) => `data: ${JSON.stringify(o)}\r\n\r\n`;
const respuestaGemini = (finishReason: string) => new Response(
  sse({ candidates: [{ content: { parts: [{ text: 'pensando', thought: true }, { text: '**Qué hacer ahora**\n' }] } }] }) +
  sse({ candidates: [{ content: { parts: [{ text: '- Mantén la calma (Art. 59).' }] }, finishReason }] }),
  { headers: { 'content-type': 'text/event-stream' } });
let gFinish = 'STOP';
usarFetchGemini((async (url: string, init: any) => { gUrl = url; gBody = JSON.parse(init.body); return respuestaGemini(gFinish); }) as any);
const preguntar = (messages: object[]) => fetch('http://localhost:3998/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages }) }).then(x => x.text());
const g = await preguntar([{ role: 'user', content: 'hola' }, { role: 'assistant', content: 'respuesta' }, { role: 'user', content: 'sigo' }]);
check('gemini: modelo por defecto', gUrl.includes('/models/gemini-3.8-flash:streamGenerateContent'), gUrl.split('/models/')[1]);
check('gemini: envía texto sin el razonamiento', g.includes('Qué hacer ahora') && g.includes('Art. 59') && !g.includes('pensando') && g.includes('"fin":true'));
check('gemini: reglamento en el sistema', gBody.systemInstruction.parts[1].text === SISTEMA.reglamento);
check('gemini: roles user/model', gBody.contents.map((c: any) => c.role).join() === 'user,model,user');
delete process.env.CONTEXTO; // por defecto: búsqueda
await preguntar([{ role: 'user', content: 'Me detuvo un agente por usar el celular y me quiere quitar las placas' }]);
const parcial = gBody.systemInstruction.parts[1].text as string;
check('búsqueda: manda menos texto', parcial.length < SISTEMA.reglamento.length / 3, `${Math.round(100 * parcial.length / SISTEMA.reglamento.length)}% del reglamento`);
check('búsqueda: incluye el artículo del celular', parcial.includes('referencia="Artículo 38, fracción II"'));
check('búsqueda: incluye el procedimiento (Art. 62)', parcial.includes('<articulo numero="62"'));
process.env.CONTEXTO = 'completo';
gFinish = 'MAX_TOKENS';
check('gemini: avisa si se corta', (await preguntar([{ role: 'user', content: 'x' }])).includes('se cortó'));
usarFetchGemini((async () => new Response('{"error":{"code":429}}', { status: 429 })) as any);
check('gemini: error de cuota', (await preguntar([{ role: 'user', content: 'x' }])).includes('saturado'));

const malo = await fetch('http://localhost:3998/api/chat', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'assistant', content: 'x' }] }) });
check('rechaza conversación inválida', malo.status === 400);
const home = await fetch('http://localhost:3998/');
check('sirve la app', home.status === 200 && (await home.text()).includes('DerechoVial'));
const tras = await fetch('http://localhost:3998/../../etc/passwd');
check('no sale de la carpeta pública', !(await tras.text()).includes('root:'));

// App Android (Capacitor): CORS solo para su origen
const pre = await fetch('http://localhost:3998/api/chat', { method: 'OPTIONS', headers: { origin: 'https://localhost', 'access-control-request-method': 'POST' } });
check('CORS: preflight de la app Android', pre.status === 204 && pre.headers.get('access-control-allow-origin') === 'https://localhost');
const ajeno = await fetch('http://localhost:3998/api/chat', { method: 'OPTIONS', headers: { origin: 'https://otro-sitio.com' } });
check('CORS: otros sitios no', ajeno.headers.get('access-control-allow-origin') === null);

servidor.close();
console.log(fails ? `${fails} fallaron` : 'Todas las pruebas del chat pasaron');
process.exit(fails ? 1 : 0);
