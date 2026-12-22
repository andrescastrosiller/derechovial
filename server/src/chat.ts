// Endpoint de chat: la persona describe su situación y la IA responde con el Reglamento completo como contexto.
// Proveedor por defecto: Gemini (GEMINI_API_KEY). Con AI_PROVIDER=claude usa Claude (ANTHROPIC_API_KEY).
import type { IncomingMessage, ServerResponse } from 'node:http';
import Anthropic from '@anthropic-ai/sdk';
import { SISTEMA, sistemaPara } from './prompt.js';

// Por defecto se manda solo lo relevante (búsqueda, ≈8-11K tokens). CONTEXTO=completo manda el Reglamento entero (≈57K).
const contexto = () => (process.env.CONTEXTO === 'completo' ? 'completo' : 'busqueda');
type Sistema = { instrucciones: string; reglamento: string };
const proveedor = () => (process.env.AI_PROVIDER === 'claude' ? 'claude' : 'gemini');
const MODEL = process.env.CLAUDE_MODEL ?? 'claude-opus-5-5';
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? 'gemini-3.8-flash';
const MAX_MENSAJES = 20;
const MAX_CARACTERES = 4000;

type Turno = { role: 'user' | 'assistant'; content: string };
export type ClaudeLike = Pick<Anthropic, 'beta'>;

let cliente: ClaudeLike | undefined;
export const usarCliente = (c: ClaudeLike) => { cliente = c; };
const claude = () => (cliente ??= new Anthropic());

// Para pruebas: reemplaza fetch en las llamadas a Gemini.
let fetchGemini: typeof fetch = (...a) => fetch(...a);
export const usarFetchGemini = (f: typeof fetch) => { fetchGemini = f; };

type Final = 'ok' | 'rechazo' | 'cortada';
type Enviar = (d: object) => void;
class ErrorIA extends Error { constructor(public tipo: 'saturado' | 'clave' | 'otro', msg: string) { super(msg); } }

async function chatClaude(turnos: Turno[], sistema: Sistema, enviar: Enviar, res: ServerResponse): Promise<Final> {
  try {
    const stream = claude().beta.messages.stream({
      model: MODEL,
      max_tokens: 64000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      system: [
        { type: 'text', text: sistema.instrucciones },
        // El reglamento completo no cambia entre solicitudes: se guarda en caché una hora. Los fragmentos de
        // búsqueda cambian con cada pregunta, así que guardarlos en caché solo costaría más.
        sistema === SISTEMA
          ? { type: 'text', text: sistema.reglamento, cache_control: { type: 'ephemeral', ttl: '1h' } }
          : { type: 'text', text: sistema.reglamento },
      ],
      messages: turnos,
    });
    res.on('close', () => stream.abort());
    for await (const ev of stream) {
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') enviar({ t: ev.delta.text });
    }
    const final = await stream.finalMessage();
    return final.stop_reason === 'refusal' ? 'rechazo' : final.stop_reason === 'max_tokens' ? 'cortada' : 'ok';
  } catch (err) {
    if (err instanceof Anthropic.APIUserAbortError) throw err;
    if (err instanceof Anthropic.RateLimitError) throw new ErrorIA('saturado', String(err));
    if (err instanceof Anthropic.AuthenticationError) throw new ErrorIA('clave', String(err));
    throw err;
  }
}

async function chatGemini(turnos: Turno[], sistema: Sistema, enviar: Enviar, res: ServerResponse): Promise<Final> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new ErrorIA('clave', 'Falta GEMINI_API_KEY');
  const ctrl = new AbortController();
  res.on('close', () => ctrl.abort());
  const r = await fetchGemini(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    signal: ctrl.signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sistema.instrucciones }, { text: sistema.reglamento }] },
      contents: turnos.map(t => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.content }] })),
      generationConfig: { maxOutputTokens: 32768 },
    }),
  });
  if (!r.ok || !r.body) {
    const detalle = await r.text().catch(() => '');
    if (r.status === 429 || r.status === 503) throw new ErrorIA('saturado', `Gemini ${r.status}: ${detalle.slice(0, 300)}`);
    if (r.status === 401 || r.status === 403 || /API_KEY_INVALID/.test(detalle)) throw new ErrorIA('clave', `Gemini ${r.status}: ${detalle.slice(0, 300)}`);
    throw new ErrorIA('otro', `Gemini ${r.status}: ${detalle.slice(0, 300)}`);
  }
  let razon = '', buffer = '';
  const leerLinea = (linea: string) => {
    if (!linea.startsWith('data:')) return;
    const ev = JSON.parse(linea.slice(5));
    if (ev.promptFeedback?.blockReason) razon = 'SAFETY';
    const cand = ev.candidates?.[0];
    for (const p of cand?.content?.parts ?? []) if (p.text && !p.thought) enviar({ t: p.text });
    if (cand?.finishReason) razon = cand.finishReason;
  };
  const decoder = new TextDecoder();
  for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    const lineas = buffer.split(/\r?\n/);
    buffer = lineas.pop() ?? '';
    lineas.forEach(leerLinea);
  }
  if (buffer) leerLinea(buffer);
  if (razon === 'MAX_TOKENS') return 'cortada';
  if (razon && razon !== 'STOP') return 'rechazo';
  return 'ok';
}

// Límite simple por IP para cuidar el costo: 20 preguntas cada 10 minutos.
const visitas = new Map<string, number[]>();
function permitido(ip: string) {
  const ahora = Date.now(), ventana = 10 * 60_000;
  const lista = (visitas.get(ip) ?? []).filter(t => ahora - t < ventana);
  if (lista.length >= 20) { visitas.set(ip, lista); return false; }
  lista.push(ahora); visitas.set(ip, lista); return true;
}

async function leerJson(req: IncomingMessage, limite = 100_000): Promise<unknown> {
  let body = '';
  for await (const chunk of req) { body += chunk; if (body.length > limite) throw new Error('demasiado grande'); }
  return JSON.parse(body);
}

function validar(x: unknown): Turno[] | string {
  const msgs = (x as { messages?: unknown })?.messages;
  if (!Array.isArray(msgs) || msgs.length === 0) return 'Falta la conversación.';
  if (msgs.length > MAX_MENSAJES) return 'La conversación es demasiado larga. Empieza una nueva.';
  for (const m of msgs) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || !m.content.trim()) return 'Mensaje inválido.';
    if (m.content.length > MAX_CARACTERES) return `Cada mensaje puede tener hasta ${MAX_CARACTERES} caracteres.`;
  }
  if (msgs[0].role !== 'user' || msgs[msgs.length - 1].role !== 'user') return 'La conversación debe empezar y terminar con tu mensaje.';
  return msgs.map(m => ({ role: m.role, content: m.content.trim() }));
}

export async function manejarChat(req: IncomingMessage, res: ServerResponse) {
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
  const json = (code: number, error: string) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify({ error }));
  if (!permitido(ip)) return json(429, 'Hiciste muchas preguntas seguidas. Espera unos minutos.');

  let turnos: Turno[] | string;
  try { turnos = validar(await leerJson(req)); } catch { return json(400, 'Solicitud inválida.'); }
  if (typeof turnos === 'string') return json(400, turnos);

  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive' });
  const enviar = (d: object) => res.write(`data: ${JSON.stringify(d)}\n\n`);

  try {
    const sistema = contexto() === 'busqueda' ? await sistemaPara(turnos.filter(t => t.role === 'user').map(t => t.content)) : SISTEMA;
    const final = await (proveedor() === 'claude' ? chatClaude : chatGemini)(turnos, sistema, enviar, res);
    if (final === 'rechazo') enviar({ aviso: 'No pude responder esta pregunta. Intenta describir tu situación de otra forma.' });
    if (final === 'cortada') enviar({ aviso: 'La respuesta se cortó por su longitud.' });
    enviar({ fin: true });
  } catch (err) {
    if (err instanceof Anthropic.APIUserAbortError || (err as Error)?.name === 'AbortError') return;
    console.error(err);
    let msg = 'No pude conectarme con la IA. Intenta de nuevo.';
    if (err instanceof ErrorIA && err.tipo === 'saturado') msg = 'El servicio está saturado. Intenta en un minuto.';
    else if (err instanceof ErrorIA && err.tipo === 'clave') msg = 'El servidor no tiene configurada la clave de la IA.';
    enviar({ error: msg });
  } finally {
    res.end();
  }
}
