// Convierte el texto del Reglamento de Tránsito CDMX en una base de artículos (data/articulos.json).
// Uso: pdftotext data/reglamento-transito-cdmx-2025-10-10.pdf /tmp/reglamento.txt
//      node scripts/build-kb.mjs /tmp/reglamento.txt
import { readFileSync, writeFileSync } from 'node:fs';

const src = process.argv[2];
if (!src) throw new Error('Pasa la ruta del texto extraído con pdftotext');
const raw = readFileSync(src, 'utf8').replace(/\f/g, '\n');

// Cuerpo principal: de "Artículo 1" hasta los anexos.
const start = raw.search(/^\s*Artículo\s+1\s*\.-/m);
const end = raw.search(/^\s*ANEXO 1/m);
const body = raw.slice(start, end > 0 ? end : undefined);

// Limpia notas de reforma al pie y números de página sueltos.
const clean = body
  .split('\n')
  .filter(l => !/^\s*(Reforma|Adición|Derogado|Derogada|Fe de erratas)[^\n]*(publicad[ao]|GOC|Gaceta)/i.test(l))
  .filter(l => !/^\s*\d{1,3}\s*$/.test(l))
  .join('\n');

// Divide por encabezados de título/capítulo y de artículo.
const lines = clean.split('\n');
const articles = [];
let titulo = '', capitulo = '', cur = null, pendingHeading = [];
const headRe = /^\s*Artículo\s+(\d+)\s*(Bis|Ter)?\s*\.?\s*-?\s*(.*)$/;

for (let i = 0; i < lines.length; i++) {
  const l = lines[i].trim();
  if (!l) continue;
  if (/^TÍTULO\s+\S+$/.test(l)) { titulo = l; pendingHeading = ['titulo']; continue; }
  if (/^CAP[IÍ]TULO\s+[IVXL]+$/.test(l)) { capitulo = l; pendingHeading = ['capitulo']; continue; }
  if (pendingHeading.length && /^[A-ZÁÉÍÓÚÑ ,]+$/.test(l) && l.length > 3) {
    // Nombre del título o capítulo en mayúsculas (puede ocupar varias líneas).
    if (pendingHeading[0] === 'titulo') titulo += ' ' + l; else capitulo += ' ' + l;
    continue;
  }
  pendingHeading = [];
  const m = headRe.exec(l);
  if (m && (!cur || Number(m[1]) >= Number(cur.numero.split(' ')[0]))) {
    cur = { numero: m[1] + (m[2] ? ' ' + m[2] : ''), titulo: titulo.trim(), capitulo: capitulo.trim(), texto: m[3] };
    articles.push(cur);
    continue;
  }
  if (cur) cur.texto += '\n' + l;
}

// Une líneas partidas por el PDF dentro de un mismo párrafo, conservando el inicio de fracciones e incisos.
for (const a of articles) {
  a.texto = a.texto
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\d{3}\s*$/gm, "")
    .replace(/([.;:,)])\s?\d{1,3}$/gm, "$1")
    .replace(/\n(?!([IVXL]+\.|[a-z]\)|\d+\.)\s)/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

const out = {
  fuente: 'Reglamento de Tránsito de la Ciudad de México',
  version: 'Última reforma publicada en la Gaceta Oficial de la Ciudad de México el 10 de octubre de 2025',
  url: 'https://paot.org.mx/centro/reglamentos/df/pdf/2025/RGTO_TRANSITO_CDMX_10_10_2025.pdf',
  generado: new Date().toISOString().slice(0, 10),
  articulos: articles,
};
writeFileSync(new URL('../data/articulos.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(`${articles.length} artículos: ${articles.map(a => a.numero).join(', ')}`);
