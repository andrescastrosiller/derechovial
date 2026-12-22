// Base de conocimiento: el texto literal del Reglamento de Tránsito CDMX, dividido por artículo y fracción.
import { readFileSync } from 'node:fs';

export type Articulo = { numero: string; titulo: string; capitulo: string; texto: string };
type Data = { fuente: string; version: string; url: string; generado: string; articulos: Articulo[] };

const data: Data = JSON.parse(readFileSync(new URL('../data/articulos.json', import.meta.url), 'utf8'));

export const FUENTE = { nombre: data.fuente, version: data.version, url: data.url };
export const UMA_2026 = 117.31; // Valor diario vigente desde el 1 de febrero de 2026 (INEGI)
export const articulos = data.articulos;

const STOP = new Set('a al ante con de del el en la las lo los o para por que se si sin su sus un una y e u me mi te tu le les es son como cuando donde cual'.split(' '));
export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const tokens = (s: string) => norm(s).split(/[^a-z0-9ñ]+/).filter(t => t.length > 1 && !STOP.has(t));
// Raíz simple para que "multas" encuentre "multa" y "estacionarse" encuentre "estacionar".
const stem = (t: string) => t.replace(/(mente|ciones|cion|arse|erse|irse|ando|endo|ados|idas|idos|adas|ado|ida|ido|ada|es|s)$/, '') || t;

type Seg = { art: Articulo; ref: string; texto: string; terms: Map<string, number>; len: number };

// Cada fracción (I., II., ...) es un segmento, para devolver solo la parte que responde.
const segs: Seg[] = [];
for (const art of articulos) {
  const parts = art.texto.split(/\n(?=[IVXL]+\.\s)/);
  const intro = parts[0];
  parts.forEach((p, i) => {
    const frac = i === 0 ? '' : (/^([IVXL]+)\./.exec(p)?.[1] ?? '');
    const texto = i === 0 ? p : p;
    const ctx = i === 0 ? texto : `${intro.split('\n')[0]}\n${texto}`;
    const terms = new Map<string, number>();
    for (const t of tokens(`${ctx} ${art.capitulo}`)) terms.set(stem(t), (terms.get(stem(t)) ?? 0) + 1);
    segs.push({ art, ref: `Artículo ${art.numero}${frac ? `, fracción ${frac}` : ''}`, texto: ctx, terms, len: [...terms.values()].reduce((a, b) => a + b, 0) });
  });
}
const df = new Map<string, number>();
for (const s of segs) for (const t of s.terms.keys()) df.set(t, (df.get(t) ?? 0) + 1);
const avg = segs.reduce((a, s) => a + s.len, 0) / segs.length;

export type Fragmento = { id: number; referencia: string; articulo: string; ubicacion: string; texto_literal: string };
/** Todas las fracciones del Reglamento, en orden. El id es su posición (lo usa el índice de embeddings). */
export const FRAGMENTOS: Fragmento[] = segs.map((s, id) => ({
  id,
  referencia: s.ref,
  articulo: s.art.numero,
  ubicacion: [s.art.titulo, s.art.capitulo].filter(Boolean).join(' / '),
  texto_literal: s.texto,
}));

/** Búsqueda BM25 sobre el texto literal. Devuelve fragmentos con su artículo y fracción. */
export function buscar(consulta: string, max = 5) {
  const q = [...new Set(tokens(consulta).map(stem))];
  const N = segs.length, k1 = 1.4, b = 0.75;
  const scored = segs.map(s => {
    let score = 0;
    for (const t of q) {
      const f = s.terms.get(t); if (!f) continue;
      const idf = Math.log(1 + (N - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
      score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * s.len / avg));
    }
    return { s, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, max);
  return scored.map(({ s, score }) => ({
    id: segs.indexOf(s),
    referencia: s.ref,
    articulo: s.art.numero,
    ubicacion: [s.art.titulo, s.art.capitulo].filter(Boolean).join(' / '),
    texto_literal: s.texto,
    relevancia: Number(score.toFixed(2)),
  }));
}

export function leer(numero: string) {
  const n = norm(numero).replace(/^art(iculo|\.)?\s*/, '').replace(/\s+/g, ' ').trim();
  return articulos.find(a => norm(a.numero) === n);
}

export const pesos = (n: number) => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 });
