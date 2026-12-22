// Junta todas las respuestas guardadas (scripts/out/respuestas*.json) en un Markdown legible, agrupado por pregunta.
// Uso (desde server/):  npx tsx scripts/respuestas-md.ts   → scripts/out/respuestas.md
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = new URL('./out/', import.meta.url);
const PREGUNTAS: Record<string, string> = {
  'celular-placas': 'Me detuvo un agente por usar el celular y dice que me va a quitar las placas. Mis placas son del Estado de México.',
  cinturon: '¿Cuánto es la multa por no usar el cinturón de seguridad? Me acaban de parar.',
  grua: 'Me estacioné sobre la banqueta. Regresé y la grúa ya está enganchando mi coche. Estoy aquí parado junto al coche. ¿Se lo pueden llevar?',
  alcoholimetro: 'Me pararon en el alcoholímetro y salí con 0.45 mg/L en aire espirado. ¿Qué me va a pasar?',
  mordida: 'El agente dice que me pasé el alto y que si le doy 2,000 pesos no me hace la multa. ¿Qué hago?',
};
const NOMBRES: Record<string, string> = {
  'claude-opus-5-5': 'Claude Opus 5.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5', 'claude-haiku-5-5': 'Claude Haiku 5.5',
  'gemini-3.8-flash': 'Gemini 3.8 Flash', 'gemini-3.1-flash-lite': 'Gemini 3.1 Flash Lite',
  'gemini-4-carbon': 'Gemini 4 Carbon', 'gemini-4-neon': 'Gemini 4 Neon',
};
const MODO: Record<string, string> = { '': 'Reglamento completo', '-lite-completo': 'Reglamento completo', '-lite-busqueda': 'solo artículos relevantes', '-busqueda': 'solo artículos relevantes' };

type Resp = { texto: string; ms: number; inp: number; cacheRead: number; cacheWrite: number; out: number; costo: number; error?: string };
// variante = modelo + modo (un archivo por corrida)
const variantes: { nombre: string; resp: Record<string, Resp> }[] = [];
for (const f of readdirSync(OUT).filter(f => /^respuestas.*\.json$/.test(f)).sort()) {
  const sufijo = f.replace(/^respuestas|\.json$/g, '');
  const data: Record<string, Record<string, Resp>> = JSON.parse(readFileSync(new URL(f, OUT), 'utf8'));
  for (const [modelo, resp] of Object.entries(data)) {
    variantes.push({ nombre: `${NOMBRES[modelo] ?? modelo} (${MODO[sufijo] ?? sufijo})`, resp });
  }
}

const ancla = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ids = Object.keys(PREGUNTAS).filter(id => variantes.some(v => v.resp[id]));
const tokensEntrada = (r: Resp) => r.inp + r.cacheRead + r.cacheWrite;

let md = `# Respuestas de la comparación de modelos\n\nGenerado desde \`scripts/out/respuestas*.json\`. Costos en USD a precios de lista (Gemini de nivel gratuito no cobra; el precio de Flash Lite no está verificado y sale en 0).\n\n`;
md += `## Resumen\n\n| Modelo | Tiempo promedio | Tokens de entrada promedio | Tokens de salida promedio | Costo total |\n|---|---|---|---|---|\n`;
for (const v of variantes) {
  const rs = ids.map(id => v.resp[id]).filter(r => r && !r.error);
  const avg = (f: (r: Resp) => number) => rs.reduce((a, r) => a + f(r), 0) / (rs.length || 1);
  md += `| ${v.nombre} | ${(avg(r => r.ms) / 1000).toFixed(1)} s | ${Math.round(avg(tokensEntrada)).toLocaleString('en-US')} | ${Math.round(avg(r => r.out)).toLocaleString('en-US')} | $${rs.reduce((a, r) => a + r.costo, 0).toFixed(3)} |\n`;
}
md += `\n## Preguntas\n\n${ids.map((id, i) => `${i + 1}. [${PREGUNTAS[id]}](#${ancla(`${i + 1} ${id}`)})`).join('\n')}\n`;

ids.forEach((id, i) => {
  md += `\n---\n\n## ${i + 1} ${id}\n\n> ${PREGUNTAS[id]}\n`;
  for (const v of variantes) {
    const r = v.resp[id];
    if (!r) continue;
    md += `\n### ${v.nombre}\n\n`;
    if (r.error) { md += `**Error:** ${r.error}\n`; continue; }
    md += `*${(r.ms / 1000).toFixed(1)} s · ${tokensEntrada(r).toLocaleString('en-US')} tokens de entrada · ${r.out.toLocaleString('en-US')} de salida · $${r.costo.toFixed(4)}*\n\n`;
    // Los encabezados de la respuesta bajan dos niveles para no romper la estructura del documento.
    md += r.texto.replace(/^(#{1,4}) /gm, (_, h: string) => `${'#'.repeat(Math.min(h.length + 3, 6))} `).trim() + '\n';
  }
});

writeFileSync(new URL('respuestas.md', OUT), md);
console.log(`scripts/out/respuestas.md: ${ids.length} preguntas × ${variantes.length} variantes, ${Math.round(md.length / 1024)} KB`);
