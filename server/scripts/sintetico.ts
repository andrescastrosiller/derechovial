// Genera datos sintéticos para entrenar (fine-tuning) un modelo con el estilo del chat.
//
// Cada ejemplo tiene la misma forma que una pregunta real en la app:
//   system    = instrucciones del chat + los artículos que elige la búsqueda (sistemaPara)
//   user      = una pregunta inventada a partir de una fracción del Reglamento
//   assistant = la respuesta de un modelo fuerte, revisada automáticamente
// Así el modelo entrenado aprende a responder CON los artículos que le manda la app, no de memoria.
//
// Uso (en server/):
//   npx tsx --env-file=.env scripts/sintetico.ts            # 100 ejemplos
//   N=1000 MODELO=gemini-3.8-flash npx tsx --env-file=.env scripts/sintetico.ts
// Se puede cortar y volver a correr: continúa donde se quedó (scripts/out/sintetico/crudo.jsonl).
// Salida: train.jsonl, test.jsonl, rechazados.jsonl y revision.md en scripts/out/sintetico/.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { FRAGMENTOS, UMA_2026, type Fragmento } from '../src/kb.js';
import { sistemaPara } from '../src/prompt.js';

const N = Number(process.env.N ?? 100);
const MODELO = process.env.MODELO ?? process.env.GEMINI_MODEL ?? 'gemini-3.1-flash-lite';
const PAUSA = Number(process.env.PAUSA ?? 4500); // ms entre llamadas, para el límite por minuto del plan gratis
const MAX_FRAG = Number(process.env.FRAGMENTOS ?? 8); // artículos de contexto por ejemplo (menos = entrena más rápido)
const POR_FRAGMENTO = 4;
const KEY = process.env.GEMINI_API_KEY;

const DIR = new URL('./out/sintetico/', import.meta.url);
mkdirSync(DIR, { recursive: true });
const CRUDO = new URL('crudo.jsonl', DIR);

const ESTILOS = [
  'nervioso, en el momento, frases cortas y con errores de dedo',
  'coloquial chilango con jerga (el poli, la mordida, el torito, chelas, el corralón, me levantó la grúa)',
  'formal y detallado, como alguien que quiere saber exactamente sus derechos',
  'con un dato que cambia la respuesta (placas de otro estado, moto, taxi, transporte de carga, menor de edad, etc.)',
  'pregunta corta de una línea',
  'después del hecho: ya le pusieron la multa o se llevaron el auto y quiere saber qué sigue',
];

// ---------- utilidades ----------
const dormir = (ms: number) => new Promise(r => setTimeout(r, ms));
class SinCuota extends Error {}

// Pseudoaleatorio con semilla: el mismo N da siempre los mismos fragmentos.
function mezclar<T>(xs: T[], semilla = 42) {
  const a = [...xs];
  let s = semilla;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

async function gemini(body: object): Promise<string> {
  for (let intento = 0; ; intento++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY! }, body: JSON.stringify(body),
    });
    if (r.ok) {
      const j: any = await r.json();
      const cand = j.candidates?.[0];
      if (cand?.finishReason && cand.finishReason !== 'STOP') throw new Error(`finishReason ${cand.finishReason}`);
      return (cand?.content?.parts ?? []).filter((p: any) => p.text && !p.thought).map((p: any) => p.text).join('');
    }
    const t = await r.text();
    if (r.status === 429 && /PerDay|per day|daily/i.test(t)) throw new SinCuota(`Se acabó la cuota diaria de ${MODELO}`);
    if ((r.status === 429 || r.status >= 500) && intento < 5) { await dormir(15000 * (intento + 1)); continue; }
    throw new Error(`Gemini ${r.status}: ${t.slice(0, 300)}`);
  }
}

// ---------- 1. preguntas ----------
type Pregunta = { pregunta: string; estilo: string; puntos_clave: string[] };

async function preguntasPara(f: Fragmento, estilos: string[]): Promise<Pregunta[]> {
  const prompt = `Este es un fragmento del Reglamento de Tránsito de la Ciudad de México:

<fragmento referencia="${f.referencia}" ubicacion="${f.ubicacion}">
${f.texto_literal}
</fragmento>

Escribe ${estilos.length} preguntas realistas que haría un conductor, ciclista, motociclista o peatón en la CDMX y que se respondan con este fragmento. Una por cada estilo, en este orden:
${estilos.map((e, i) => `${i + 1}. ${e}`).join('\n')}

Reglas:
- Escribe como habla la gente, en primera persona, describiendo su situación. No menciones el número de artículo ni copies el texto del reglamento.
- Si el fragmento es puramente administrativo o no le sirve a un ciudadano, haz preguntas sobre a quién aplica o qué significa en la práctica.
- En "puntos_clave" pon de 1 a 3 hechos concretos del fragmento que una buena respuesta debe mencionar.`;
  const texto = await gemini({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: { type: 'ARRAY', items: { type: 'OBJECT', required: ['pregunta', 'estilo', 'puntos_clave'], properties: {
        pregunta: { type: 'STRING' }, estilo: { type: 'STRING' }, puntos_clave: { type: 'ARRAY', items: { type: 'STRING' } },
      } } },
    },
  });
  return (JSON.parse(texto) as Pregunta[]).filter(p => p.pregunta?.trim());
}

// ---------- 2. respuesta, igual que en la app ----------
async function responder(pregunta: string) {
  const sistema = await sistemaPara([pregunta], { maxFragmentos: MAX_FRAG });
  const system = `${sistema.instrucciones}\n\n${sistema.reglamento}`;
  const respuesta = await gemini({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: pregunta }] }],
    generationConfig: { maxOutputTokens: 8192 },
  });
  return { system, respuesta };
}

// ---------- 3. revisión automática ----------
const sinEspacios = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

// Revisa la aritmética de las multas: cada monto en pesos cerca de una mención de UMA debe ser un múltiplo
// de la UMA o de media UMA (por el descuento del 50%). Atrapa cuentas mal hechas como "10 UMA = $1,200".
// Los montos redondos ($500, $2,000) no vienen de UMA (p. ej. lo que pidió el agente) y no se revisan.
const MONTO = /\$\s?(\d[\d,]*(?:\.\d{1,2})?)/g;
export function calculosMal(respuesta: string) {
  const mal: string[] = [];
  for (const m of respuesta.matchAll(MONTO)) {
    const antes = respuesta.slice(Math.max(0, m.index! - 300), m.index);
    if (!/UMA|unidades de medida/i.test(antes)) continue;
    const pesos = Number(m[1].replace(/,/g, ''));
    if (!pesos || pesos % 50 === 0) continue;
    const mitades = Math.round(pesos / (UMA_2026 / 2));
    const cuadra = mitades > 0 && Math.abs(mitades * UMA_2026 / 2 - pesos) <= 1;
    if (!cuadra) mal.push(respuesta.slice(Math.max(0, m.index! - 40), m.index! + m[0].length).replace(/\s+/g, ' '));
  }
  return mal;
}

export function revisar(system: string, respuesta: string, objetivo: string) {
  const enContexto = new Set([...system.matchAll(/numero="(\d+)"|Artículo (\d+)/g)].map(m => m[1] ?? m[2]));
  // "Art. 62", "Arts. 59 y 60", "Artículos 64, 66 y 67"
  const citas = new Set<string>();
  // Se ignoran los artículos de otras leyes ("Art. 230 del Código Fiscal").
  const OTRA_LEY = /^\s*(?:,?\s*fr(?:acción|\.)?\s*[IVXL]+\s*,?\s*)?(?:del?|de la)\s+(?:C[oó]digo|Ley|Constituci[oó]n)/i;
  for (const m of respuesta.matchAll(/\bArt(?:s?\.|ículos?)\s*((?:\d+(?:\s*(?:,|y|e)\s*)?)+)/gi)) {
    if (OTRA_LEY.test(respuesta.slice(m.index! + m[0].length, m.index! + m[0].length + 40))) continue;
    for (const n of m[1].match(/\d+/g) ?? []) citas.add(n);
  }
  const inventadas = [...citas].filter(n => !enContexto.has(n));

  // Citas textuales largas entre comillas deben existir en el contexto.
  const ctx = sinEspacios(system);
  const comillas = [...respuesta.matchAll(/[“"«]([^”"»\n]{30,})[”"»]/g)].map(m => m[1]);
  // Una cita con huecos ("texto [...] texto") se revisa por partes.
  // Las frases en primera persona ("prefiero que me haga la boleta") son lo que la persona puede decir, no citas.
  const citasFalsas = comillas.filter(c => !/\b(me|yo|mi|estoy|prefiero|quiero|usted|por favor)\b/i.test(c)).filter(c => c.split(/\[\s*(?:\.\.\.|…)\s*\]|\.\.\.|…/)
    .map(p => sinEspacios(p.replace(/[*_]/g, '')).replace(/^[\s,;:.]+|[\s,;:.]+$/g, ''))
    .some(p => p.length >= 15 && !ctx.includes(p.slice(0, 120))));

  const malCalculados = calculosMal(respuesta);

  const problemas = [
    respuesta.trim().length < 200 && 'respuesta muy corta',
    citas.size === 0 && 'no cita artículos',
    inventadas.length > 0 && `cita artículos que no estaban en el contexto: ${inventadas.join(', ')}`,
    citasFalsas.length > 0 && `${citasFalsas.length} cita(s) textual(es) que no están en el reglamento`,
    malCalculados.length > 0 && `cálculo en pesos incorrecto: ${malCalculados.join(' | ')}`,
  ].filter(Boolean) as string[];
  return {
    ok: problemas.length === 0,
    problemas,
    cita_objetivo: citas.has(objetivo),
    objetivo_en_contexto: enContexto.has(objetivo),
    citas: [...citas],
    inventadas,
  };
}

// ---------- principal ----------
type Registro = {
  id: string; fragmento: number; referencia: string; articulo: string; estilo: string; puntos_clave: string[];
  pregunta: string; system: string; respuesta: string; revision: ReturnType<typeof revisar>;
};

async function main() {
  if (!KEY) { console.error('Falta GEMINI_API_KEY (corre con --env-file=.env)'); process.exit(1); }
  const hechos: Registro[] = existsSync(CRUDO)
    ? readFileSync(CRUDO, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  const listos = new Set(hechos.map(h => h.id));
  console.log(`Modelo ${MODELO}. Ya hay ${hechos.length} ejemplos; meta ${N}.`);

  const candidatos = mezclar(FRAGMENTOS.filter(f => f.texto_literal.length >= 120));
  let llamadas = 0;
  try {
    for (const [k, f] of candidatos.entries()) {
      if (hechos.length >= N) break;
      if (listos.has(`${f.id}-0`)) continue;
      const estilos = Array.from({ length: POR_FRAGMENTO }, (_, i) => ESTILOS[(k + i) % ESTILOS.length]);
      if (llamadas++) await dormir(PAUSA);
      let preguntas: Pregunta[];
      try { preguntas = await preguntasPara(f, estilos); }
      catch (e) { if (e instanceof SinCuota) throw e; console.warn(`  ${f.referencia}: no se pudieron generar preguntas (${e})`); continue; }

      for (const [i, p] of preguntas.slice(0, POR_FRAGMENTO).entries()) {
        if (hechos.length >= N) break;
        await dormir(PAUSA);
        let r;
        try { r = await responder(p.pregunta); }
        catch (e) { if (e instanceof SinCuota) throw e; console.warn(`  respuesta fallida (${e})`); continue; }
        const reg: Registro = {
          id: `${f.id}-${i}`, fragmento: f.id, referencia: f.referencia, articulo: f.articulo, estilo: estilos[i] ?? p.estilo,
          puntos_clave: p.puntos_clave, pregunta: p.pregunta, system: r.system, respuesta: r.respuesta,
          revision: revisar(r.system, r.respuesta, f.articulo),
        };
        appendFileSync(CRUDO, JSON.stringify(reg) + '\n');
        hechos.push(reg);
        console.log(`${String(hechos.length).padStart(4)}/${N} ${reg.revision.ok ? 'OK   ' : 'RECH.'} ${f.referencia} · ${p.pregunta.slice(0, 60).replace(/\n/g, ' ')}`);
      }
    }
  } catch (e) {
    if (!(e instanceof SinCuota)) throw e;
    console.warn(`\n${e.message}. Lo generado se guardó; vuelve a correr el script mañana para continuar.`);
  }
  exportar(hechos);
}

// ---------- archivos para entrenar y para revisar ----------
function exportar(hechos: Registro[]) {
  // Vuelve a revisar todo con la versión actual de revisar() (por si mejoró desde que se generaron).
  for (const h of hechos) h.revision = revisar(h.system, h.respuesta, h.articulo);
  const buenos = hechos.filter(h => h.revision.ok);
  const malos = hechos.filter(h => !h.revision.ok);
  // Prueba = ~10% de los fragmentos, completos: el modelo nunca ve esas fracciones al entrenar.
  // Siempre deja algo para entrenar: con una sola fracción, no hay prueba.
  // fragmento -1 = respuestas de la comparación de modelos (preguntas de la app): siempre para entrenar.
  const frags = mezclar([...new Set(buenos.map(h => h.fragmento).filter(x => x >= 0))], 7);
  const fragsPrueba = new Set(frags.slice(0, Math.min(frags.length - 1, Math.max(1, Math.round(frags.length * 0.1)))));
  const chat = (h: Registro) => JSON.stringify({
    messages: [{ role: 'system', content: h.system }, { role: 'user', content: h.pregunta }, { role: 'assistant', content: h.respuesta }],
    meta: { id: h.id, referencia: h.referencia, articulo: h.articulo, estilo: h.estilo, puntos_clave: h.puntos_clave },
  });
  const train = buenos.filter(h => !fragsPrueba.has(h.fragmento));
  const test = buenos.filter(h => fragsPrueba.has(h.fragmento));
  writeFileSync(new URL('train.jsonl', DIR), train.map(chat).join('\n') + '\n');
  writeFileSync(new URL('test.jsonl', DIR), test.map(chat).join('\n') + '\n');
  writeFileSync(new URL('rechazados.jsonl', DIR), malos.map(h => JSON.stringify({ ...h, system: undefined })).join('\n') + '\n');

  const pct = (a: number) => hechos.length ? `${Math.round(100 * a / hechos.length)}%` : '0%';
  const md = [
    `# Datos sintéticos: revisión`,
    ``,
    `Generado con \`${MODELO}\`, ${MAX_FRAG} artículos de contexto por ejemplo.`,
    ``,
    `| | |`, `|---|---|`,
    `| Ejemplos generados | ${hechos.length} |`,
    `| Pasaron la revisión automática | ${buenos.length} (${pct(buenos.length)}) |`,
    `| Para entrenar / para probar | ${train.length} / ${test.length} |`,
    `| Citan el artículo del que salió la pregunta | ${pct(hechos.filter(h => h.revision.cita_objetivo).length)} |`,
    `| La búsqueda encontró ese artículo | ${pct(hechos.filter(h => h.revision.objetivo_en_contexto).length)} |`,
    ``,
    `La revisión automática rechaza respuestas que citan artículos que no se le dieron, citas textuales que no existen en el Reglamento y cálculos en pesos que no cuadran con UMA = ${UMA_2026}. **No revisa si la respuesta es correcta en el fondo:** lee una muestra antes de entrenar.`,
    ``,
    `## Rechazados`,
    ``,
    ...(malos.length ? malos.map(h => `- **${h.id}** (${h.referencia}): ${h.revision.problemas.join('; ')}. _${h.pregunta.replace(/\n/g, ' ')}_`) : ['Ninguno.']),
    ``,
    `## Ejemplos`,
    ``,
    ...hechos.flatMap(h => [
      `### ${h.revision.ok ? '✅' : '❌'} ${h.id} · ${h.referencia}`,
      ``,
      `**Estilo:** ${h.estilo}  `,
      `**Debe mencionar:** ${h.puntos_clave.join('; ')}  `,
      `**Citas:** ${h.revision.citas.join(', ') || 'ninguna'}${h.revision.cita_objetivo ? '' : ' (no cita el artículo objetivo)'}`,
      ``,
      `> ${h.pregunta.replace(/\n/g, '\n> ')}`,
      ``,
      h.respuesta.replace(/^(#{1,3}) /gm, '#### '),
      ``,
      `---`,
      ``,
    ]),
  ].join('\n');
  writeFileSync(new URL('revision.md', DIR), md);
  console.log(`\nListo: ${buenos.length}/${hechos.length} aprobados → train.jsonl (${train.length}), test.jsonl (${test.length}).`);
  console.log(`Revisa: scripts/out/sintetico/revision.md`);
}

const directo = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (!directo) {
  // importado (pruebas): no genera nada
} else if (process.env.SOLO_EXPORTAR === '1') {
  exportar(existsSync(CRUDO) ? readFileSync(CRUDO, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);
} else {
  await main();
}
