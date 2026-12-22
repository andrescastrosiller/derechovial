// Genera data/embeddings.json: un vector por fracción del Reglamento, para la búsqueda por significado.
// Uso (desde server/):  npm run build-embeddings   (necesita GEMINI_API_KEY, p. ej. en server/.env)
// Correrlo de nuevo cada vez que cambie data/articulos.json.
import { writeFileSync } from 'node:fs';
import { FRAGMENTOS } from '../src/kb.js';
import { DIMENSIONES, MODELO_EMBEDDINGS, embeber, huellaReglamento } from '../src/semantica.js';

const LOTE = 100;
const vectores: number[][] = [];
for (let i = 0; i < FRAGMENTOS.length; i += LOTE) {
  // Se incluye la referencia y la ubicación para que el vector sepa de qué trata la fracción.
  const textos = FRAGMENTOS.slice(i, i + LOTE).map(f => `${f.referencia} (${f.ubicacion})\n${f.texto_literal}`);
  for (let intento = 0; ; intento++) {
    try { vectores.push(...await embeber(textos, 'RETRIEVAL_DOCUMENT')); break; }
    catch (e) {
      if (intento >= 4) throw e;
      console.log(`  reintento en ${15 * (intento + 1)}s: ${String(e).slice(0, 120)}`);
      await new Promise(r => setTimeout(r, 15000 * (intento + 1)));
    }
  }
  console.log(`${Math.min(i + LOTE, FRAGMENTOS.length)}/${FRAGMENTOS.length} fracciones`);
}

// 5 decimales bastan para comparar vectores y mantienen el archivo chico.
const redondo = vectores.map(v => v.map(x => Math.round(x * 1e5) / 1e5));
writeFileSync(new URL('../data/embeddings.json', import.meta.url),
  JSON.stringify({ modelo: MODELO_EMBEDDINGS, dimensiones: DIMENSIONES, huella: huellaReglamento(), vectores: redondo }));
console.log(`Listo: data/embeddings.json (${vectores.length} vectores de ${DIMENSIONES} dimensiones)`);
