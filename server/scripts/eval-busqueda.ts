// ¿La búsqueda encuentra la fracción correcta? Compara palabras (BM25), significado (embeddings) y ambas.
// Uso (desde server/):  npx tsx --env-file=.env scripts/eval-busqueda.ts
// Cada caso: pregunta y la referencia que debe aparecer (verificada a mano en data/articulos.json).
import { sistemaPara } from '../src/prompt.js';
import { buscarSemantico } from '../src/semantica.js';
import { FRAGMENTOS } from '../src/kb.js';

const CASOS: [string, string][] = [
  // Redacción normal
  ['Me detuvo un agente por usar el celular y dice que me va a quitar las placas. Mis placas son del Estado de México.', 'Artículo 38, fracción II'],
  ['¿Cuánto es la multa por no usar el cinturón de seguridad? Me acaban de parar.', 'Artículo 37, fracción II'],
  ['Me estacioné sobre la banqueta. Regresé y la grúa ya está enganchando mi coche. ¿Se lo pueden llevar?', 'Artículo 30, fracción I'],
  ['Me pararon en el alcoholímetro y salí con 0.45 mg/L en aire espirado. ¿Qué me va a pasar?', 'Artículo 50'],
  ['El agente dice que me pasé el alto y que si le doy 2,000 pesos no me hace la multa. ¿Qué hago?', 'Artículo 10, fracción VI'],
  ['me paso el rojo un poli y me quiere quitar la licencia', 'Artículo 10, fracción VI'],
  ['me pararon en el torito', 'Artículo 50'],
  ['¿puedo dar vuelta a la derecha con el semáforo en rojo?', 'Artículo 10, fracción VI'],
  // Coloquial / sin palabras del reglamento
  ['me agarraron con unas chelas manejando', 'Artículo 50'],
  ['iba texteando en el tráfico y me paró una patrulla', 'Artículo 38, fracción II'],
  ['no traía puesto el cinto', 'Artículo 37, fracción II'],
  ['iba a 100 en el periférico y me pararon', 'Artículo 9'],
  ['llevaba a mi hijo de 5 años adelante sin sillita', 'Artículo 39'],
  ['andaba en la moto sin casco', 'Artículo 37, fracción III'],
  ['me metí con la moto al carril del metrobús', 'Artículo 21, fracción III'],
  ['me pararon porque mis vidrios están muy oscuros', 'Artículo 43, fracción VII'],
  ['le pegué a otro coche, nadie salió lastimado, ¿qué hago?', 'Artículo 54'],
];

const coincide = (ref: string, esperado: string) => ref === esperado || ref.startsWith(esperado + ',');
const pos = (refs: string[], esperado: string) => { const i = refs.findIndex(r => coincide(r, esperado)); return i < 0 ? null : i + 1; };

const res = { palabras: [] as (number | null)[], significado: [] as (number | null)[], ambas: [] as (number | null)[] };
for (const [q, esperado] of CASOS) {
  const p = (await sistemaPara([q], { semantica: false })).referencias;
  const s = (await buscarSemantico(q, 12)).map(id => FRAGMENTOS[id].referencia);
  const a = (await sistemaPara([q])).referencias;
  const [rp, rs, ra] = [pos(p, esperado), pos(s, esperado), pos(a, esperado)];
  res.palabras.push(rp); res.significado.push(rs); res.ambas.push(ra);
  const f = (r: number | null) => (r ? `#${r}`.padEnd(4) : '--  ');
  console.log(`palabras ${f(rp)} significado ${f(rs)} ambas ${f(ra)}  ${q.slice(0, 60)}  → ${esperado}`);
}
console.log('\nPosición = lugar de la fracción correcta entre los 12 fragmentos enviados (-- = no se envió).');
for (const [k, v] of Object.entries(res)) {
  const ok = v.filter(x => x !== null) as number[];
  console.log(`${k.padEnd(12)} encontró ${ok.length}/${v.length}   en el top 3: ${ok.filter(x => x <= 3).length}/${v.length}`);
}
