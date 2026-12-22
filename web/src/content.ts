// Contenido basado en el Reglamento de Tránsito de la Ciudad de México
// (versión con reforma publicada en la Gaceta Oficial el 10 de octubre de 2025).
// Cada entrada cita el artículo para que la persona pueda mostrarlo.

export const UMA = 117.31; // Valor diario 2026, vigente desde el 1 de febrero de 2026 (INEGI)
export const REGLAMENTO = 'Reglamento de Tránsito CDMX, reforma del 10/10/2025';

export type Fine = {
  id: string;
  name: string;
  art: string;
  uma: [number, number, number];
  points?: string;
  note?: string;
};

// Multas comunes con su rango mínimo, medio y máximo en UMA.
export const FINES: Fine[] = [
  { id: 'celular', name: 'Usar el celular con el auto en movimiento', art: 'Art. 38, fr. II, inciso e', uma: [30, 32, 35], points: '3 puntos a la licencia y 1 a la placa' },
  { id: 'velocidad', name: 'Exceso de velocidad', art: 'Art. 9', uma: [10, 15, 20], points: '6 puntos a la licencia' },
  { id: 'rojo', name: 'Pasarse el alto o la luz roja', art: 'Art. 10, fr. VI', uma: [10, 15, 20], points: '3 puntos a la licencia' },
  { id: 'cinturon', name: 'No usar cinturón de seguridad (conductor o pasajeros)', art: 'Art. 37, fr. II, inciso b', uma: [5, 7, 10], points: '1 punto a la licencia' },
  { id: 'seguro', name: 'No traer póliza de seguro vigente', art: 'Art. 46', uma: [20, 30, 40] },
  { id: 'banqueta', name: 'Estacionarse en banqueta, cruce peatonal o ciclovía', art: 'Art. 30, fr. I', uma: [10, 15, 20], points: '3 puntos a la licencia', note: 'Si no estás presente o te niegas a mover el auto, puede ir al corralón (Art. 67, fr. II).' },
  { id: 'primaria', name: 'Estacionarse en vía primaria', art: 'Art. 30, fr. II', uma: [10, 15, 20], points: '1 punto a la licencia', note: 'Si no estás presente o te niegas a mover el auto, puede ir al corralón (Art. 67, fr. II).' },
  { id: 'claxon', name: 'Usar el claxon sin necesidad o hacer ruido excesivo', art: 'Art. 7, fr. III', uma: [5, 7, 10], points: '1 punto a la licencia' },
  { id: 'insulto', name: 'Insultar o agredir a un agente', art: 'Art. 7, fr. I', uma: [20, 25, 30] },
];

export const pesos = (uma: number) =>
  (uma * UMA).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });

export type Step = { text: string; art: string };

// Lo que el agente debe hacer al detenerte (Art. 59, fr. II y Art. 60).
export const STOP_STEPS: Step[] = [
  { text: 'Detenerte en un lugar adecuado, de preferencia cerca de una cámara de videovigilancia.', art: 'Art. 59 II a' },
  { text: 'Reportar por radio el motivo y tus placas. Si no está autorizado para infraccionar, debe pedir apoyo de un agente que sí lo esté.', art: 'Art. 59 II b' },
  { text: 'Identificarse con su nombre y número de placa.', art: 'Art. 59 II c' },
  { text: 'Decirte qué infracción cometiste, mostrarte el artículo y la sanción mínima, media y máxima.', art: 'Art. 59 II d' },
  { text: 'Pedirte licencia, tarjeta de circulación y póliza de seguro solo para revisarlas.', art: 'Art. 59 II e' },
  { text: 'Si no procede multa, solo amonestarte verbalmente.', art: 'Art. 59 II f' },
  { text: 'Llenar la boleta solo si es agente autorizado para infraccionar. Puedes consultarla en medios electrónicos o en un Módulo de Atención Ciudadana.', art: 'Art. 59 II g' },
  { text: 'Devolverte tus documentos si están vigentes y corresponden al auto y a ti.', art: 'Art. 59 II h' },
];

export const TICKET_FIELDS = [
  'Artículos que prevén la infracción y la sanción',
  'Fecha, hora, lugar y descripción de lo que pasó',
  'Placas del vehículo',
  'Tu nombre, domicilio y número de licencia, si estabas presente',
  'Nombre, número de placa, adscripción y firma del agente',
];

export const ALCOHOL_STEPS: Step[] = [
  { text: 'Te piden entrar al carril confinado del punto de revisión.', art: 'Art. 51 I a' },
  { text: 'Te entrevistan sobre si tomaste alcohol y piden licencia, tarjeta de circulación y póliza.', art: 'Art. 51 I b' },
  { text: 'Si no muestras signos de haber tomado, sigues tu camino.', art: 'Art. 51 I c' },
  { text: 'Si muestras signos, personal técnico te hace la prueba con un aparato autorizado. Si estás bajo el límite y tu auto tiene placas de la CDMX, sigues tu camino.', art: 'Art. 51 I d' },
  { text: 'Si rebasas el límite, llenan y firman contigo un formato foliado de cadena de custodia y te entregan copia de la tirilla de resultados.', art: 'Art. 51 I e' },
  { text: 'Te presentan ante el Juez Cívico.', art: 'Art. 51 I g' },
];

export const TOW_DOCS = [
  'Comprobante de propiedad o legal posesión del auto',
  'Las llaves del auto',
  'Comprobante de que pagaste las multas y derechos de arrastre y almacenaje',
  'Tarjeta de circulación vigente',
  'Tenencia y derechos de control vehicular pagados del año anterior',
  'Póliza de seguro de responsabilidad civil vigente',
];

export type Rule = { title: string; art: string; text: string; tags: string };

export const RULES: Rule[] = [
  { title: '¿Quién puede multarme?', art: 'Art. 4 fr. I Bis y Art. 60', text: 'Solo un agente autorizado para infraccionar puede llenar y firmar una boleta. La policía de Seguridad Ciudadana puede detenerte en revisiones, hechos de tránsito o delitos, pero no multarte. Los agentes autorizados usan un brazalete que dice "Autorizado para infraccionar" y un equipo electrónico portátil.', tags: 'agente policia autorizado multa boleta brazalete' },
  { title: '¿Le puedo pagar la multa al agente?', art: 'Art. 62 y 64', text: 'No. Las multas con equipo portátil siempre son económicas y se pagan en oficinas de la Tesorería o centros autorizados, incluidos los medios electrónicos. El reglamento no contempla pagarle al agente.', tags: 'pago efectivo mordida soborno tesoreria' },
  { title: '¿Me pueden quitar la licencia, la tarjeta o las placas?', art: 'Art. 62', text: 'Solo en dos casos: si tu auto tiene placas de otro estado o país (retiran la placa delantera, la licencia o la tarjeta, y te la devuelven en oficinas de Seguridad Ciudadana después de pagar), o si rebasas el límite de alcohol (retienen la licencia). En los demás casos deben devolverte tus documentos.', tags: 'licencia placas tarjeta retener quitar documentos foraneo' },
  { title: '¿Qué debe decir la boleta?', art: 'Art. 60', text: 'Artículos de la infracción y de la sanción; fecha, hora, lugar y descripción; placas; tus datos si estabas presente; y nombre, número de placa, adscripción y firma del agente.', tags: 'boleta infraccion requisitos firma' },
  { title: 'Descuento por pronto pago', art: 'Art. 62', text: 'Tienes 30 días naturales desde la notificación para pagar con 50% de descuento, salvo algunas excepciones (Art. 30 fr. XXI y Art. 33 fr. II).', tags: 'descuento pago 50 por ciento plazo' },
  { title: 'Límite de alcohol', art: 'Art. 50', text: 'Prohibido manejar con más de 0.4 mg/L de alcohol en aire espirado o 0.8 g/L en sangre. Para transporte público, escolar, de carga o de emergencia el límite es cero. Debes hacerte la prueba si la autoridad lo pide.', tags: 'alcohol alcoholimetro limite prueba' },
  { title: 'Sanción por rebasar el límite de alcohol', art: 'Art. 50 y 51', text: 'Arresto inconmutable de 20 a 36 horas, 6 puntos a la licencia y el auto va al depósito. Para recuperarlo debes cumplir la sanción y pagar arrastre y almacenaje. Si el auto es de otra persona y no cumples la sanción en 30 días, el dueño paga 60 UMA para recuperarlo.', tags: 'alcohol torito arresto corralon' },
  { title: '¿Cuándo me pueden llevar el auto al corralón?', art: 'Art. 67', text: 'Solo en los casos que lista el Art. 67. En muchas faltas de estacionamiento, solo si no estás presente o te niegas a retirar el auto justo después de la multa. También si te detienen por otra falta y tienes multas sin pagar de más de 30 días. Antes de arrastrarlo deben sellar el auto.', tags: 'grua corralon deposito arrastre' },
  { title: 'Autos que no pueden ir al corralón', art: 'Art. 68', text: 'Los que tienen permiso o distintivo para personas con discapacidad y los que transportan sustancias peligrosas.', tags: 'grua discapacidad excepcion deposito' },
  { title: 'Puntos y cancelación de licencia', art: 'Art. 64 y 66', text: 'La licencia se cancela al juntar 12 puntos y no puedes tramitar otra en 3 años. Los puntos duran un año desde cada boleta. La placa empieza con 10 puntos que bajan con las infracciones captadas por cámaras.', tags: 'puntos licencia cancelacion placa fotocivicas' },
  { title: '¿Cómo impugno una multa?', art: 'Art. 69', text: 'Puedes presentar un recurso de inconformidad ante la autoridad, demandar ante el Tribunal de Justicia Administrativa de la CDMX o promover un amparo. Las multas captadas por cámaras se pueden recurrir en línea ante la Consejería Jurídica.', tags: 'impugnar recurso tribunal amparo defensa' },
  { title: '¿Dónde denuncio a un agente?', art: 'Art. 70', text: 'Ante el Ministerio Público, la Secretaría de la Contraloría General, el Órgano Interno de Control o la Dirección General de Asuntos Internos de la SSC.', tags: 'denuncia queja agente asuntos internos extorsion' },
  { title: 'Límites de velocidad', art: 'Art. 9', text: '80 km/h en carriles centrales de vías de acceso controlado, 50 en vías primarias, 40 en secundarias, 30 en zonas de tránsito calmado, 20 en zonas escolares y de hospitales, 10 en estacionamientos. Rebasar el límite por más de 40% en cámara cuesta 5 puntos a la placa.', tags: 'velocidad limite km fotocivicas' },
  { title: 'Seguro obligatorio', art: 'Art. 46', text: 'Todo auto debe tener póliza de responsabilidad civil por daños a terceros. Sin ella, la multa es de 20, 30 o 40 UMA.', tags: 'seguro poliza responsabilidad civil' },
  { title: 'Celular al manejar', art: 'Art. 38 fr. II e', text: 'Prohibido usar el celular con el auto en movimiento; manipúlalo solo detenido. Multa de 30, 32 o 35 UMA, 3 puntos a la licencia y 1 a la placa.', tags: 'celular telefono distraccion' },
];
