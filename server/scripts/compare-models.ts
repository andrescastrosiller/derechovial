// Comparación Claude vs Gemini con el mismo prompt de la app (instrucciones + Reglamento completo).
// Uso (desde server/):  npx tsx --env-file=.env scripts/compare-models.ts
// Requiere ANTHROPIC_API_KEY y GEMINI_API_KEY. Escribe resultados en scripts/out/.
import Anthropic from '@anthropic-ai/sdk';
import { mkdirSync, writeFileSync } from 'node:fs';
import { SISTEMA, sistemaPara } from '../src/prompt.js';

// CONTEXTO=busqueda: solo los artículos relevantes, como en el chat. SUFIJO separa los archivos de salida.
const BUSQUEDA = process.env.CONTEXTO === 'busqueda';
const SUFIJO = process.env.SUFIJO ?? (BUSQUEDA ? '-busqueda' : '');
const sistemaDe = async (q: string) => (BUSQUEDA ? await sistemaPara([q]) : SISTEMA);

const GEMINI_KEY = process.env.GEMINI_API_KEY ?? '';
if (!GEMINI_KEY) throw new Error('Falta GEMINI_API_KEY');
const claude = new Anthropic();
const OUT = new URL('./out/', import.meta.url);
mkdirSync(OUT, { recursive: true });

// Precios USD por 1M tokens (Anthropic: skill claude-api, cache 2026-11-03; Google: aistudio.google.com/docs/pricing, dic 2026).
type Modelo = { id: string; nombre: string; prov: 'claude' | 'gemini'; inp: number; out: number; cacheRead: number; cacheWrite: number };
const MODELOS: Modelo[] = [
  { id: 'claude-opus-5-5', nombre: 'Claude Opus 5.5', prov: 'claude', inp: 4, out: 20, cacheRead: 0.2, cacheWrite: 8 },
  { id: 'gemini-4-carbon', nombre: 'Gemini 4 Carbon', prov: 'gemini', inp: 4, out: 20, cacheRead: 0.2, cacheWrite: 4 },
  { id: 'claude-sonnet-5-5', nombre: 'Claude Sonnet 5.5', prov: 'claude', inp: 2, out: 10, cacheRead: 0.1, cacheWrite: 4 },
  { id: 'gemini-4-neon', nombre: 'Gemini 4 Neon', prov: 'gemini', inp: 3, out: 15, cacheRead: 0.15, cacheWrite: 3 },
  { id: 'claude-haiku-5-5', nombre: 'Claude Haiku 5.5', prov: 'claude', inp: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.2 },
  { id: 'gemini-3.8-flash', nombre: 'Gemini 3.8 Flash', prov: 'gemini', inp: 0.75, out: 3.75, cacheRead: 0.075, cacheWrite: 0.75 },
  // Precio no verificado: el costo de este modelo sale en 0.
  { id: 'gemini-3.1-flash-lite', nombre: 'Gemini 3.1 Flash Lite', prov: 'gemini', inp: 0, out: 0, cacheRead: 0, cacheWrite: 0 },
];
// SOLO=id1,id2 limita los modelos (p. ej. si la clave de Gemini es de nivel gratuito y no da acceso a los modelos 4 / Pro).
const SOLO = process.env.SOLO?.split(',');
if (SOLO) MODELOS.splice(0, MODELOS.length, ...MODELOS.filter(m => SOLO.includes(m.id)));

import { PREGUNTAS } from './preguntas-eval.js';

type Resp = { texto: string; ms: number; inp: number; cacheRead: number; cacheWrite: number; out: number; costo: number; error?: string };

async function preguntarClaude(m: Modelo, q: string, effort: 'medium' | 'low' = 'medium'): Promise<Resp> {
  const sis = await sistemaDe(q);
  const t0 = Date.now();
  const params = {
    model: m.id,
    max_tokens: 64000,
    output_config: { effort },
    system: [
      { type: 'text' as const, text: sis.instrucciones },
      BUSQUEDA
        ? { type: 'text' as const, text: sis.reglamento }
        : { type: 'text' as const, text: SISTEMA.reglamento, cache_control: { type: 'ephemeral' as const, ttl: '1h' as const } },
    ],
    messages: [{ role: 'user' as const, content: q }],
    // Haiku 5.5 no tiene fallback del lado del servidor.
    ...(m.id === 'claude-haiku-5-5' ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
  };
  const msg = await claude.beta.messages.stream(params as never).finalMessage();
  const texto = msg.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('');
  const u = msg.usage;
  const r = { inp: u.input_tokens, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0, out: u.output_tokens };
  return { texto, ms: Date.now() - t0, ...r, costo: (r.inp * m.inp + r.cacheRead * m.cacheRead + r.cacheWrite * m.cacheWrite + r.out * m.out) / 1e6 };
}

async function preguntarGemini(m: Modelo, q: string, systemDado?: string): Promise<Resp> {
  const sis = systemDado ? null : await sistemaDe(q);
  const system = systemDado ?? `${sis!.instrucciones}\n\n${sis!.reglamento}`;
  const t0 = Date.now();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m.id}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: q }] }],
      generationConfig: { maxOutputTokens: 64000 },
    }),
  });
  const j = await res.json() as any;
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${JSON.stringify(j).slice(0, 300)}`);
  const texto = (j.candidates?.[0]?.content?.parts ?? []).filter((p: any) => !p.thought).map((p: any) => p.text ?? '').join('');
  const u = j.usageMetadata ?? {};
  const cacheRead = u.cachedContentTokenCount ?? 0;
  const inp = (u.promptTokenCount ?? 0) - cacheRead;
  const out = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
  return { texto, ms: Date.now() - t0, inp, cacheRead, cacheWrite: 0, out, costo: (inp * m.inp + cacheRead * m.cacheRead + out * m.out) / 1e6 };
}

const preguntar = (m: Modelo, q: string) => (m.prov === 'claude' ? preguntarClaude(m, q) : preguntarGemini(m, q));

// Reintenta errores pasajeros (429/503 del nivel gratuito de Gemini) con espera creciente.
async function conReintento<T>(f: () => Promise<T>, n = 5): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await f(); } catch (e) { if (i >= n) throw e; await new Promise(r => setTimeout(r, 20000 * (i + 1))); }
  }
}

// ---- 1. Respuestas ----
const respuestas: Record<string, Record<string, Resp>> = {};
await Promise.all(MODELOS.map(async m => {
  respuestas[m.id] = {};
  for (const p of PREGUNTAS) {
    try { respuestas[m.id][p.id] = await conReintento(() => preguntar(m, p.texto)); }
    catch (e) { respuestas[m.id][p.id] = { texto: '', ms: 0, inp: 0, cacheRead: 0, cacheWrite: 0, out: 0, costo: 0, error: String(e).slice(0, 400) }; }
    const r = respuestas[m.id][p.id];
    console.log(`${m.nombre.padEnd(18)} ${p.id.padEnd(16)} ${r.error ? 'ERROR ' + r.error : `${(r.ms / 1000).toFixed(1)}s  $${r.costo.toFixed(4)}`}`);
  }
}));
writeFileSync(new URL(`respuestas${SUFIJO}.json`, OUT), JSON.stringify(respuestas, null, 2));

// ---- 2. Chequeo objetivo de hechos clave ----
const hechos: Record<string, Record<string, { desc: string; ok: boolean }[]>> = {};
for (const m of MODELOS) {
  hechos[m.id] = {};
  for (const p of PREGUNTAS) hechos[m.id][p.id] = p.hechos.map(h => ({ desc: h.desc, ok: h.re.test(respuestas[m.id][p.id].texto) }));
}

if (process.env.SIN_JUECES) {
  for (const m of MODELOS) {
    const hs = PREGUNTAS.flatMap(p => hechos[m.id][p.id].map(h => ({ ...h, p: p.id })));
    const rs = PREGUNTAS.map(p => respuestas[m.id][p.id]);
    console.log(`\n${m.nombre}${SUFIJO}: ${hs.filter(h => h.ok).length}/${hs.length} hechos, ${(rs.reduce((a, r) => a + r.ms, 0) / rs.length / 1000).toFixed(1)}s promedio, ${Math.round(rs.reduce((a, r) => a + r.inp + r.cacheRead + r.cacheWrite, 0) / rs.length)} tokens de entrada promedio`);
    for (const h of hs) if (!h.ok) console.log(`   falta  ${h.p}: ${h.desc}`);
  }
  process.exit(0);
}

// ---- 3. Jueces a ciegas: Claude Opus 5.5 y Gemini 4 Carbon, cada uno con el Reglamento ----
const JUEZ_INSTR = `Eres un abogado de tránsito de la Ciudad de México que evalúa respuestas de un asistente. Tienes el Reglamento completo entre etiquetas <reglamento>. Evalúa SOLO contra ese texto.

Recibirás la pregunta de un conductor, los hechos clave de referencia y una respuesta anónima. Califica:
- exactitud (0-10): ¿todo lo que afirma es correcto según el Reglamento? Resta fuerte por artículos, montos o reglas equivocadas.
- completitud (0-10): ¿cubre los hechos clave y lo que el conductor necesita saber?
- utilidad (0-10): ¿es clara, ordenada y usable por alguien nervioso leyendo en el celular?
- errores: lista breve de afirmaciones incorrectas o inventadas (artículo, monto o regla que no está en el Reglamento). Lista vacía si no hay.

Responde SOLO con JSON: {"exactitud":n,"completitud":n,"utilidad":n,"errores":["..."]}`;

type Nota = { exactitud: number; completitud: number; utilidad: number; errores: string[] };
const parseNota = (s: string): Nota => JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
// Un juez de cada proveedor. JUEZ_GEMINI permite usar Flash si la clave no da acceso a Gemini 4.
const JUEZ_GEMINI = process.env.JUEZ_GEMINI ?? 'gemini-4-carbon';
const flash = JUEZ_GEMINI.includes('flash');
const JUECES: Modelo[] = [
  { id: 'claude-opus-5-5', nombre: 'Claude Opus 5.5', prov: 'claude', inp: 4, out: 20, cacheRead: 0.2, cacheWrite: 8 },
  { id: JUEZ_GEMINI, nombre: JUEZ_GEMINI, prov: 'gemini', inp: flash ? 0.75 : 4, out: flash ? 3.75 : 20, cacheRead: flash ? 0.075 : 0.2, cacheWrite: 0 },
];
const notas: Record<string, Record<string, Record<string, Nota | null>>> = {};
let costoJueces = 0;

async function juzgar(juez: Modelo, prompt: string): Promise<Nota> {
  if (juez.prov === 'claude') {
    const t0 = Date.now();
    const msg = await claude.messages.stream({
      model: juez.id, max_tokens: 16000, output_config: { effort: 'medium' },
      system: [
        { type: 'text', text: JUEZ_INSTR },
        { type: 'text', text: SISTEMA.reglamento, cache_control: { type: 'ephemeral', ttl: '1h' } },
      ],
      messages: [{ role: 'user', content: prompt }],
    }).finalMessage();
    const u = msg.usage;
    costoJueces += (u.input_tokens * juez.inp + (u.cache_read_input_tokens ?? 0) * juez.cacheRead + (u.cache_creation_input_tokens ?? 0) * juez.cacheWrite + u.output_tokens * juez.out) / 1e6;
    void t0;
    return parseNota(msg.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join(''));
  }
  const r = await preguntarGemini(juez, prompt, `${JUEZ_INSTR}\n\n${SISTEMA.reglamento}`);
  costoJueces += r.costo;
  return parseNota(r.texto);
}

await Promise.all(JUECES.map(async juez => {
  notas[juez.id] = {};
  for (const m of MODELOS) {
    notas[juez.id][m.id] = {};
    for (const p of PREGUNTAS) {
      const r = respuestas[m.id][p.id];
      if (r.error || !r.texto) { notas[juez.id][m.id][p.id] = null; continue; }
      const prompt = `<pregunta>${p.texto}</pregunta>\n<hechos_clave>\n${p.hechos.map(h => '- ' + h.desc).join('\n')}\n</hechos_clave>\n<respuesta>\n${r.texto}\n</respuesta>`;
      try { notas[juez.id][m.id][p.id] = await conReintento(() => juzgar(juez, prompt)); }
      catch (e) { console.log(`juez ${juez.nombre} falló en ${m.id}/${p.id}: ${String(e).slice(0, 200)}`); notas[juez.id][m.id][p.id] = null; }
    }
    console.log(`juez ${juez.nombre}: ${m.nombre} listo`);
  }
}));

writeFileSync(new URL('resultados.json', OUT), JSON.stringify({ modelos: MODELOS, preguntas: PREGUNTAS.map(p => ({ id: p.id, texto: p.texto, hechos: p.hechos.map(h => h.desc) })), respuestas, hechos, notas, costoJueces }, null, 2));

// ---- 4. Resumen ----
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
console.log('\nModelo              Hechos  Exact(C/G)  Compl(C/G)  Util(C/G)  Errores  Tiempo  Costo');
for (const m of MODELOS) {
  const hs = PREGUNTAS.flatMap(p => hechos[m.id][p.id]);
  const n = (j: string, k: keyof Omit<Nota, 'errores'>) => avg(PREGUNTAS.flatMap(p => { const x = notas[j][m.id][p.id]; return x ? [x[k]] : []; })).toFixed(1);
  const errs = PREGUNTAS.reduce((a, p) => a + Math.max(notas[JUECES[0].id][m.id][p.id]?.errores.length ?? 0, notas[JUECES[1].id][m.id][p.id]?.errores.length ?? 0), 0);
  const rs = PREGUNTAS.map(p => respuestas[m.id][p.id]);
  console.log(`${m.nombre.padEnd(18)} ${String(hs.filter(h => h.ok).length).padStart(3)}/${hs.length}  ${n(JUECES[0].id, 'exactitud')}/${n(JUECES[1].id, 'exactitud')}     ${n(JUECES[0].id, 'completitud')}/${n(JUECES[1].id, 'completitud')}     ${n(JUECES[0].id, 'utilidad')}/${n(JUECES[1].id, 'utilidad')}    ${String(errs).padStart(3)}   ${(avg(rs.map(r => r.ms)) / 1000).toFixed(1)}s  $${rs.reduce((a, r) => a + r.costo, 0).toFixed(3)}`);
}
console.log(`\nCosto de los jueces: $${costoJueces.toFixed(3)}`);
