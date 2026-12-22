// Búsqueda por significado: cada fracción del Reglamento tiene un vector (embedding) precalculado en
// data/embeddings.json (se genera con `npm run build-embeddings`). La pregunta se convierte en vector con
// la API de Gemini y se buscan las fracciones más parecidas. Si no hay índice, clave o respuesta a tiempo,
// devuelve [] y el chat sigue solo con la búsqueda por palabras.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { FRAGMENTOS, articulos } from './kb.js';

export const MODELO_EMBEDDINGS = 'gemini-embedding-001';
export const DIMENSIONES = 768;
const ARCHIVO = new URL('../data/embeddings.json', import.meta.url);
const ESPERA_MS = 4000;

/** Huella del texto del Reglamento: si cambia, el índice está desactualizado. */
export const huellaReglamento = () => createHash('sha256').update(JSON.stringify(articulos)).digest('hex').slice(0, 16);

type Indice = { modelo: string; dimensiones: number; huella: string; vectores: number[][] };
let indice: Indice | null | undefined;
function cargar(): Indice | null {
  if (indice !== undefined) return indice;
  indice = null;
  if (!existsSync(ARCHIVO)) return indice;
  const i: Indice = JSON.parse(readFileSync(ARCHIVO, 'utf8'));
  if (i.huella !== huellaReglamento() || i.vectores.length !== FRAGMENTOS.length) {
    console.warn('data/embeddings.json no corresponde al Reglamento actual: corre `npm run build-embeddings`. Se usa solo la búsqueda por palabras.');
    return indice;
  }
  return (indice = i);
}

let fetchEmb: typeof fetch = (...a) => fetch(...a);
/** Para pruebas: reemplaza fetch en las llamadas de embeddings. */
export const usarFetchEmbeddings = (f: typeof fetch) => { fetchEmb = f; };

export const normalizar = (v: number[]) => { const n = Math.hypot(...v) || 1; return v.map(x => x / n); };

/** Pide embeddings a Gemini (hasta 100 textos por llamada). Vectores normalizados. */
export async function embeber(textos: string[], tarea: 'RETRIEVAL_QUERY' | 'RETRIEVAL_DOCUMENT', signal?: AbortSignal): Promise<number[][]> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('Falta GEMINI_API_KEY');
  const r = await fetchEmb(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO_EMBEDDINGS}:batchEmbedContents`, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      requests: textos.map(text => ({
        model: `models/${MODELO_EMBEDDINGS}`,
        content: { parts: [{ text }] },
        taskType: tarea,
        outputDimensionality: DIMENSIONES,
      })),
    }),
  });
  if (!r.ok) throw new Error(`Embeddings ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = await r.json() as { embeddings: { values: number[] }[] };
  return j.embeddings.map(e => normalizar(e.values));
}

/** Ids de FRAGMENTOS más parecidos a la consulta, del más al menos parecido. [] si no se puede. */
export async function buscarSemantico(consulta: string, max = 8): Promise<number[]> {
  const i = cargar();
  if (!i || !consulta.trim()) return [];
  try {
    const [q] = await embeber([consulta], 'RETRIEVAL_QUERY', AbortSignal.timeout(ESPERA_MS));
    return i.vectores
      .map((v, id) => ({ id, s: v.reduce((a, x, k) => a + x * q[k], 0) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, max)
      .map(x => x.id);
  } catch (e) {
    console.warn(`Búsqueda semántica no disponible, se usa solo la de palabras: ${String(e).slice(0, 200)}`);
    return [];
  }
}
