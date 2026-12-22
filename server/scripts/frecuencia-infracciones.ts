// Cuenta qué infracciones se levantan más en la vida real, para que el generador de datos sintéticos
// haga más preguntas sobre ellas. Fuente: Datos Abiertos CDMX, "Infracciones al Reglamento de Tránsito de
// la Ciudad de México, Equipos Electrónicos" (SSC), licencia CC BY 4.0.
//
// Uso (en server/): npm run frecuencia-infracciones   → data/frecuencia-infracciones.json
import { writeFileSync } from 'node:fs';
import { FRAGMENTOS } from '../src/kb.js';

const PAQUETE = 'infracciones-al-reglamento-de-transito-de-la-ciudad-de-mexico-equipos-electronicos';
const API = `https://datos.cdmx.gob.mx/api/3/action/package_show?id=${PAQUETE}`;

const ROMANOS: [number, string][] = [[50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
function romano(n: number) {
  let s = '';
  for (const [v, r] of ROMANOS) while (n >= v) { s += r; n -= v; }
  return s;
}
// El archivo escribe la fracción a veces en romanos ("V") y a veces en arábigos ("5").
const fraccion = (f: string) => {
  const t = f.trim().toUpperCase();
  if (/^\d+$/.test(t)) return romano(Number(t));
  return /^[IVXL]+$/.test(t) ? t : '';
};

const paquete = (await (await fetch(API)).json()).result;
const recursos = paquete.resources.filter((r: any) => r.format?.toUpperCase() === 'CSV');
const conteo = new Map<string, number>();
let total = 0, sinFragmento = 0;
const referencias = new Set(FRAGMENTOS.map(f => f.referencia));
const periodos: string[] = [];

for (const r of recursos) {
  const csv = new TextDecoder('latin1').decode(await (await fetch(r.url)).arrayBuffer());
  const lineas = csv.split(/\r?\n/);
  const enc = lineas[0].split(',');
  const [iArt, iFr, iFecha] = ['articulo', 'fraccion', 'fecha_infraccion'].map(c => enc.indexOf(c));
  let fechas: string[] = [];
  for (const l of lineas.slice(1)) {
    if (!l) continue;
    const p = l.split(',');
    const fr = fraccion(p[iFr] ?? '');
    let ref = `Artículo ${p[iArt].trim()}${fr ? `, fracción ${fr}` : ''}`;
    if (!referencias.has(ref)) { ref = `Artículo ${p[iArt].trim()}`; if (!referencias.has(ref)) { sinFragmento++; continue; } }
    conteo.set(ref, (conteo.get(ref) ?? 0) + 1);
    total++;
    if (fechas.length < 1) fechas.push(p[iFecha]);
  }
  periodos.push(`${r.name.trim()} (desde ${fechas[0]})`);
  console.log(`${r.name.trim()}: ${lineas.length - 2} infracciones`);
}

const ordenado = [...conteo].sort((a, b) => b[1] - a[1]);
writeFileSync(new URL('../data/frecuencia-infracciones.json', import.meta.url), JSON.stringify({
  fuente: 'Datos Abiertos CDMX: Infracciones al Reglamento de Tránsito de la Ciudad de México, Equipos Electrónicos (SSC)',
  url: `https://datos.cdmx.gob.mx/dataset/${PAQUETE}`,
  licencia: 'CC BY 4.0',
  periodos,
  total,
  sin_fraccion_en_el_reglamento_actual: sinFragmento,
  por_fragmento: Object.fromEntries(ordenado),
}, null, 1) + '\n');
console.log(`\n${total} infracciones asignadas a ${conteo.size} fracciones (${sinFragmento} no corresponden a una fracción actual).`);
for (const [ref, n] of ordenado.slice(0, 10)) console.log(`${String(n).padStart(7)} ${(100 * n / total).toFixed(1)}%  ${ref}`);
