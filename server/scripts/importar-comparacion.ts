// Agrega a los datos de entrenamiento (scripts/out/sintetico/crudo.jsonl) las respuestas de la comparación
// de modelos (Claude Opus/Sonnet/Haiku y Gemini, scripts/out/respuestas*.json) a las 5 preguntas de la app.
//
// Muchas se generaron con el Reglamento completo en el prompt. Para entrenar se les pone el mismo contexto
// que manda la app (la búsqueda de artículos), más el texto de cualquier otro artículo que citen, y pasan la
// misma revisión automática que los datos sintéticos;
// además deben tener casi todos los hechos clave de la pregunta. Las que no cumplen se descartan.
//
// Uso (en server/): npx tsx --env-file=.env scripts/importar-comparacion.ts
// Vuelve a correr `SOLO_EXPORTAR=1 npm run sintetico` y `npm run datos:publicar` después.
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { articulos } from '../src/kb.js';
import { sistemaPara } from '../src/prompt.js';
import { PREGUNTAS } from './preguntas-eval.js';
import { revisar } from './sintetico.js';

const OUT = new URL('./out/', import.meta.url);
const CRUDO = new URL('./out/sintetico/crudo.jsonl', import.meta.url);
const MAX_FRAG = 12; // lo que usa la app

// Artículo principal de cada pregunta (para la métrica "cita el artículo correcto").
const ARTICULO: Record<string, string> = { 'celular-placas': '38', cinturon: '37', grua: '30', alcoholimetro: '50', mordida: '70' };
// Errores encontrados al revisar a mano la comparación.
const EXCLUIR: Record<string, string> = {
  'claude-haiku-5-5/alcoholimetro': 'dice que retienen la licencia por el Art. 62 en un caso donde no aplica',
};

const existentes = new Set(existsSync(CRUDO) ? readFileSync(CRUDO, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l).id) : []);
const archivos = readdirSync(OUT).filter(f => /^respuestas.*\.json$/.test(f));
let agregados = 0, descartados = 0, repetidos = 0;

for (const archivo of archivos) {
  const variante = archivo.replace(/^respuestas-?|\.json$/g, '') || 'completo';
  const datos = JSON.parse(readFileSync(new URL(archivo, OUT), 'utf8')) as Record<string, Record<string, { texto?: string }>>;
  for (const [modelo, porPregunta] of Object.entries(datos)) {
    for (const p of PREGUNTAS) {
      const respuesta = porPregunta[p.id]?.texto?.trim();
      if (!respuesta) continue;
      const id = `cmp-${modelo}-${variante}-${p.id}`;
      if (existentes.has(id)) { repetidos++; continue; }
      const hechos = p.hechos.filter(h => h.re.test(respuesta)).length;
      const motivo = EXCLUIR[`${modelo}/${p.id}`];
      const sistema = await sistemaPara([p.texto], { maxFragmentos: MAX_FRAG });
      let system = `${sistema.instrucciones}\n\n${sistema.reglamento}`;
      let revision = revisar(system, respuesta, ARTICULO[p.id]);
      // Respuestas escritas con el Reglamento completo: si citan artículos que la búsqueda no trajo,
      // se agrega el texto de esos artículos al contexto (solo si existen en el Reglamento) y se revisa de nuevo.
      const faltantes = revision.inventadas.map(n => articulos.find(a => a.numero === n));
      if (faltantes.length && faltantes.every(Boolean)) {
        const extra = faltantes.map(a => `<articulo numero="${a!.numero}" ubicacion="${[a!.titulo, a!.capitulo].filter(Boolean).join(' / ')}">\n${a!.texto}\n</articulo>`).join('\n');
        system = system.replace(/\n<\/reglamento>$/, `\n${extra}\n</reglamento>`);
        revision = revisar(system, respuesta, ARTICULO[p.id]);
      }
      const faltan = p.hechos.length - hechos;
      if (motivo || !revision.ok || faltan > 1) {
        descartados++;
        console.log(`DESCARTADA ${modelo} (${variante}) · ${p.id}: ${motivo ?? (revision.ok ? `le faltan ${faltan} hechos clave` : revision.problemas.join('; '))}`);
        continue;
      }
      const reg = {
        id, fragmento: -1, referencia: `Pregunta de la app: ${p.id}`, articulo: ARTICULO[p.id],
        estilo: `respuesta de ${modelo} (comparación de modelos, contexto ${variante})`, puntos_clave: p.hechos.map(h => h.desc),
        pregunta: p.texto, system, respuesta, revision, origen: `comparacion:${modelo}`,
      };
      appendFileSync(CRUDO, JSON.stringify(reg) + '\n');
      agregados++;
      console.log(`OK         ${modelo} (${variante}) · ${p.id}: ${hechos}/${p.hechos.length} hechos`);
    }
  }
}
console.log(`\n${agregados} agregadas, ${descartados} descartadas, ${repetidos} ya estaban.`);
