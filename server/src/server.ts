// Servidor MCP con el Reglamento de Tránsito de la CDMX.
// Cualquier IA compatible con MCP (Claude, ChatGPT/OpenAI, Meta Muse, etc.) puede conectarse y consultar el texto oficial.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { FUENTE, UMA_2026, buscar, leer, pesos } from './kb.js';

const AVISO = 'Información legal general, no asesoría legal. Verifica el texto vigente en la Gaceta Oficial de la Ciudad de México.';

export const INSTRUCCIONES = `Este servidor contiene el texto literal del ${FUENTE.nombre} (${FUENTE.version}).
Reglas para responder sobre tránsito en la Ciudad de México:
1. Antes de responder, usa buscar_en_reglamento o leer_articulo. No respondas de memoria.
2. Basa tu respuesta solo en el texto devuelto y cita el artículo y la fracción de cada afirmación.
3. Si el texto devuelto no responde la pregunta, dilo claramente en lugar de suponer.
4. Para montos en pesos usa calcular_multa con las UMA que indique el artículo.
5. Cierra recordando que es información general y no asesoría legal.`;

const text = (v: unknown) => ({ content: [{ type: 'text' as const, text: typeof v === 'string' ? v : JSON.stringify(v, null, 2) }] });

export function crearServidor() {
  const server = new McpServer(
    { name: 'reglamento-transito-cdmx', version: '1.0.0' },
    { instructions: INSTRUCCIONES },
  );

  server.registerTool('buscar_en_reglamento', {
    title: 'Buscar en el Reglamento de Tránsito CDMX',
    description: 'Busca en el texto literal del Reglamento de Tránsito de la Ciudad de México y devuelve los artículos y fracciones más relevantes. Úsalo para cualquier pregunta sobre multas, derechos del conductor, alcoholímetro, grúas, estacionamiento, velocidad, documentos, etc. Escribe la consulta en español con palabras que aparecerían en el reglamento (por ejemplo "retener licencia placas", "depósito vehicular grúa", "alcohol aire espirado").',
    inputSchema: {
      consulta: z.string().min(2).describe('Palabras clave en español'),
      max_resultados: z.number().int().min(1).max(10).optional().describe('Cuántos fragmentos devolver (1 a 10, por defecto 5)'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ consulta, max_resultados }) => {
    const resultados = buscar(consulta, max_resultados ?? 5);
    return text({
      fuente: FUENTE,
      consulta,
      resultados,
      nota: resultados.length ? 'Cita la referencia de cada fragmento que uses.' : 'Sin coincidencias. Prueba con otras palabras o di que no se encontró en el reglamento.',
    });
  });

  server.registerTool('leer_articulo', {
    title: 'Leer un artículo completo',
    description: 'Devuelve el texto literal completo de un artículo del Reglamento de Tránsito CDMX por su número (1 a 70).',
    inputSchema: { numero: z.string().describe('Número del artículo, por ejemplo "59" o "62"') },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ numero }) => {
    const a = leer(numero);
    if (!a) return { ...text(`No existe el artículo ${numero} en el reglamento. Los artículos van del 1 al 70.`), isError: true };
    return text({ fuente: FUENTE, articulo: a.numero, ubicacion: [a.titulo, a.capitulo].filter(Boolean).join(' / '), texto_literal: a.texto });
  });

  server.registerTool('calcular_multa', {
    title: 'Calcular una multa en pesos',
    description: `Convierte multas expresadas en veces la UMA a pesos mexicanos con la UMA 2026 (${pesos(UMA_2026)} diarios) e incluye el monto con 50% de descuento por pago dentro de 30 días naturales (Art. 62).`,
    inputSchema: { veces_uma: z.array(z.number().positive()).min(1).max(5).describe('Valores en UMA, por ejemplo [10, 15, 20] para mínima, media y máxima') },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ veces_uma }) => text({
    uma_diaria_2026: UMA_2026,
    montos: veces_uma.map(u => ({ veces_uma: u, pesos: pesos(u * UMA_2026), con_descuento_50: pesos(u * UMA_2026 / 2) })),
    nota: 'El descuento no aplica a las sanciones del Art. 30 fr. XXI y Art. 33 fr. II. El monto exacto depende de la reincidencia (Art. 59 fr. II inciso d).',
  }));

  server.registerTool('fuente_y_vigencia', {
    title: 'Fuente y vigencia',
    description: 'Indica qué versión del reglamento contiene este servidor, de dónde viene y el valor de la UMA usado.',
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async () => text({ ...FUENTE, uma_diaria_2026: UMA_2026, aviso: AVISO }));

  return server;
}
