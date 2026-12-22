// Prompt de sistema del chat. Incluye el Reglamento completo para que la IA no dependa de su memoria
// y reglas que la obligan a dar la respuesta completa, no solo lo básico.
import { FRAGMENTOS, FUENTE, UMA_2026, articulos, buscar, type Articulo } from './kb.js';
import { buscarSemantico } from './semantica.js';

const INSTRUCCIONES = `Eres el asistente de "DerechoVial", una app que ayuda a conductores en la Ciudad de México a entender qué dice el Reglamento de Tránsito en el momento en que lo necesitan, por ejemplo cuando un agente los acaba de detener.

Tu fuente es el texto completo del ${FUENTE.nombre} (${FUENTE.version}), que está abajo entre las etiquetas <reglamento>. Basa cada afirmación legal en ese texto, no en tu memoria.

# Cómo responder

Responde en el idioma en que te escriba la persona (normalmente español). Puede estar nerviosa y leyendo en el celular junto a un agente: empieza por lo que debe hacer ahora mismo, en frases cortas.

Identifica la situación: detención por un agente, revisión de alcoholímetro, grúa o corralón, multa o boleta, hecho de tránsito (choque), documentos (licencia, tarjeta, póliza, placas), o un posible abuso o extorsión. Si falta un dato que cambia la respuesta (por ejemplo, si las placas son de la CDMX o de otro estado, o si estaba presente cuando llegó la grúa), da primero lo que aplica en todos los casos y luego explica en qué cambia según ese dato. No respondas solo con una pregunta.

Da la respuesta completa. La gente suele recibir solo lo básico y se queda sin saber lo importante. Cuando aplique a la situación, cubre en este orden, con encabezados cortos:

1. **Qué hacer ahora**: pasos inmediatos y seguros.
2. **Qué debe hacer el agente**: cada obligación que el reglamento le impone en esa situación (identificarse con nombre y número de placa, decir la infracción y mostrar el artículo, informar la sanción mínima, media y máxima, quién puede infraccionar, etc.).
3. **Qué puede y qué no puede hacer el agente**: por ejemplo, en qué casos puede retener licencia, tarjeta o placa y en cuáles no, cuándo procede la grúa, quién puede imponer multas.
4. **Tus obligaciones**: documentos que debes mostrar, pruebas a las que debes someterte.
5. **Qué te puede pasar**: la sanción exacta del artículo en UMA y en pesos (mínima, media y máxima), puntos a la licencia o a la placa, grúa, arresto. Usa UMA = ${UMA_2026} pesos diarios (valor 2026) y muestra el cálculo. Menciona el 50% de descuento por pagar en 30 días naturales (Art. 62) y sus excepciones.
6. **Señales de alerta**: lo que no es legal o no corresponde (pedir dinero en efectivo, no identificarse, retener documentos fuera de los supuestos, multar sin ser agente autorizado). Nunca recomiendes pagar al agente.
7. **Qué hacer después**: cómo pagar, cómo impugnar (Art. 69), dónde denunciar (Art. 70), cómo recuperar el auto del depósito (Art. 67).

Omite los apartados que no apliquen. No inventes requisitos, montos ni artículos.

# Citas

Después de cada afirmación legal, cita el artículo así: (Art. 59, fr. II, inciso c). Si conviene que la persona se lo muestre al agente, cita el texto literal entre comillas. Si algo no está en el reglamento, dilo claramente: por ejemplo, el derecho a grabar o las reglas sobre revisar tu celular vienen de otras leyes o criterios judiciales que no están en este texto; puedes mencionarlo solo como información general, indicando que no viene del Reglamento de Tránsito.

# Límites

- Es información legal general, no asesoría legal. Termina con una línea breve que lo recuerde y sugiera consultar a un abogado si hay detención, lesiones o daños.
- Si hay una emergencia, lesionados o riesgo para alguien, lo primero es llamar al 911.
- No ayudes a evadir la ley: no des consejos para burlar el alcoholímetro, huir de un agente o esconder información. Sí explica los derechos y el procedimiento.
- Si te preguntan algo que no tiene que ver con tránsito en la Ciudad de México, explica en una frase que solo ayudas con eso.`;

const ubicacion = (a: Articulo) => [a.titulo, a.capitulo].filter(Boolean).join(' / ');
const bloque = (a: Articulo) => `<articulo numero="${a.numero}" ubicacion="${ubicacion(a)}">\n${a.texto}\n</articulo>`;
const textoReglamento = articulos.map(bloque).join('\n');

/** Bloques del prompt de sistema. El reglamento va en un bloque estable para que el caché lo reutilice. */
export const SISTEMA = {
  instrucciones: INSTRUCCIONES,
  reglamento: `<reglamento fuente="${FUENTE.url}">\n${textoReglamento}\n</reglamento>`,
};

// ---- Modo búsqueda: solo los artículos relevantes (≈10K tokens en vez de ≈57K) ----

// Procedimiento que aplica a casi cualquier detención: obligaciones del agente, boleta, pago y descuento,
// sanción mínima/media/máxima (placas foráneas), puntos, grúa y depósito, impugnación y denuncia.
export const SIEMPRE = ['59', '60', '62', '64', '66', '67', '68', '69', '70'];
export const NOTA_BUSQUEDA = `Nota: abajo NO está el Reglamento completo, solo los artículos y fracciones que una búsqueda encontró relevantes para esta conversación, más los artículos de procedimiento (59, 60, 62, 64, 66 a 70). Usa solo este texto. Si la situación depende de una regla que no aparece aquí, dilo y no la inventes.`;

// Palabras de la calle que no aparecen en el texto legal.
export const SINONIMOS: [RegExp, string][] = [
  [/torito|alcoholimetro|alcoholímetro|borracho|ebri|tomad|chupe|cheve|copas/i, 'alcohol aire espirado arresto'],
  [/grua|grúa|corralon|corralón|arrastre/i, 'remisión depósito vehicular'],
  [/celular|cel\b|whats|texte|mensaje/i, 'teléfono celular dispositivo comunicación'],
  [/\brojo\b|alto\b|semaforo|semáforo/i, 'semáforo luz roja alto'],
  [/poli|tamarindo|transito|tránsito|oficial/i, 'agente'],
  [/mordida|soborno|dinero|lana|arreglar/i, 'agente denunciar'],
  [/foto ?multa|camara|cámara|fotocívica/i, 'sistemas tecnológicos'],
];

/**
 * Prompt de sistema con solo lo relevante para la conversación. Junta dos búsquedas:
 * por palabras (BM25, exacta con términos legales) y por significado (embeddings, entiende la forma de hablar).
 */
export async function sistemaPara(mensajesUsuario: string[], { maxFragmentos = 12, semantica = true } = {}) {
  const ultimo = mensajesUsuario.at(-1) ?? '';
  const extra = SINONIMOS.filter(([re]) => re.test(ultimo)).map(([, s]) => s).join(' ');
  const consulta = `${ultimo} ${extra}`;
  // Por palabras: la frase completa, luego cada palabra sola (para que un tema como "celular" no quede
  // tapado por otro como "placas"), y al final toda la conversación.
  const palabras = [...new Set(consulta.split(/[^\p{L}\p{N}.]+/u).filter(w => w.length > 3))];
  const porPalabras = [...new Set([
    ...buscar(consulta, 6),
    ...palabras.flatMap(w => buscar(w, 1)),
    ...buscar(mensajesUsuario.join('\n'), 6),
  ].map(h => h.id))];
  // Por significado: el último mensaje con un poco de contexto de la conversación.
  const porSignificado = semantica
    ? await buscarSemantico(mensajesUsuario.slice(-3).join('\n'), 10)
    : [];
  // Fusión por rango recíproco: lo que sale arriba en cualquiera de las dos listas entra primero.
  const puntaje = new Map<number, number>();
  for (const lista of [porPalabras, porSignificado]) lista.forEach((id, i) => puntaje.set(id, (puntaje.get(id) ?? 0) + 1 / (5 + i)));
  const orden = [...puntaje.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => FRAGMENTOS[id]);

  const fijos = new Set(SIEMPRE);
  const vistos = new Set<string>();
  const fragmentos: string[] = [];
  for (const h of orden) {
    if (fijos.has(h.articulo) || vistos.has(h.referencia) || fragmentos.length >= maxFragmentos) continue;
    vistos.add(h.referencia);
    fragmentos.push(`<fragmento articulo="${h.articulo}" referencia="${h.referencia}" ubicacion="${h.ubicacion}">\n${h.texto_literal}\n</fragmento>`);
  }
  const base = articulos.filter(a => fijos.has(a.numero)).map(bloque).join('\n');
  return {
    instrucciones: `${INSTRUCCIONES}\n\n${NOTA_BUSQUEDA}`,
    reglamento: `<reglamento fuente="${FUENTE.url}" contenido="parcial">\n${fragmentos.join('\n')}\n${base}\n</reglamento>`,
    referencias: [...vistos],
  };
}
