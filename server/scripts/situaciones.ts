// Situaciones reales que el generador de datos sintéticos usa como semilla de preguntas, además de las
// fracciones del Reglamento. Están escritas con palabras propias a partir de:
//   - protocolo: Protocolo de Actuación Policial en materia de Circulación Peatonal, Vehicular y Seguridad Vial
//     (Acuerdo 56/2015, Gaceta Oficial del DF, 14 dic 2015; sigue publicado por la SSC). Es de antes del Reglamento
//     vigente, así que solo inspira preguntas: las respuestas se basan únicamente en el Reglamento actual.
//   - noticias: temas que la prensa trata como dudas frecuentes de conductores (Chilango 2021, El Universal 2021/2023).
//     No se copia su texto, solo el tema; sus montos y artículos pueden estar desactualizados.
export type Situacion = { id: string; fuente: 'protocolo' | 'noticias'; texto: string };

export const SITUACIONES: Situacion[] = [
  // Cómo debe actuar el agente (protocolo)
  { id: 'agente-sin-identificarse', fuente: 'protocolo', texto: 'El agente que te detiene no quiere decir su nombre ni su número de placa.' },
  { id: 'agente-no-autorizado', fuente: 'protocolo', texto: 'Un policía sin equipo para levantar boletas quiere ponerte una multa de tránsito.' },
  { id: 'boleta-sin-explicar', fuente: 'protocolo', texto: 'Te entregan la boleta pero el agente no te explica qué infracción cometiste ni cómo pagar.' },
  { id: 'solo-llamada-de-atencion', fuente: 'protocolo', texto: 'El agente solo te llama la atención por una falta y no sabes si te tiene que multar.' },
  { id: 'datos-personales', fuente: 'protocolo', texto: 'Te preocupa qué hace el agente con los datos de tu licencia y de tu auto.' },
  { id: 'inmovilizador-parquimetro', fuente: 'protocolo', texto: 'Regresas a tu auto y tiene un inmovilizador (araña) porque se venció el tiempo del parquímetro.' },
  { id: 'inmovilizador-presente', fuente: 'protocolo', texto: 'Llegas justo cuando están poniendo el inmovilizador a tu auto mal estacionado.' },
  { id: 'grua-conductor-a-bordo', fuente: 'protocolo', texto: 'Estás dentro de tu auto estacionado y la grúa lo quiere enganchar.' },
  { id: 'grua-ninos-mascota', fuente: 'protocolo', texto: 'La grúa quiere llevarse tu auto con un niño pequeño, un adulto mayor o tu mascota adentro.' },
  { id: 'oponerse-a-la-grua', fuente: 'protocolo', texto: 'Te niegas a que la grúa se lleve tu auto y el agente dice que te puede arrestar.' },
  { id: 'recuperar-del-deposito', fuente: 'protocolo', texto: 'Se llevaron tu auto al depósito y quieres saber qué documentos y pagos necesitas para sacarlo.' },
  { id: 'auto-de-empresa-en-deposito', fuente: 'protocolo', texto: 'El auto que se llevaron al depósito está a nombre de la empresa donde trabajas.' },
  { id: 'radar-velocidad', fuente: 'protocolo', texto: 'Te detienen porque un radar marcó que ibas a exceso de velocidad.' },
  // Dudas frecuentes según la prensa (noticias)
  { id: 'fotocivica-llego', fuente: 'noticias', texto: 'Te llegó una fotocívica y no sabes si tienes que pagar, tomar un curso o hacer trabajo comunitario.' },
  { id: 'placas-foraneas-camara', fuente: 'noticias', texto: 'Tu auto tiene placas de otro estado y una cámara te captó invadiendo un carril confinado.' },
  { id: 'carril-metrobus', fuente: 'noticias', texto: 'Te metiste al carril del Metrobús para dar vuelta y un agente te detuvo.' },
  { id: 'alto-corralon', fuente: 'noticias', texto: 'Te pasaste un alto y el agente dice que tu auto se va al corralón.' },
  { id: 'celular-corralon', fuente: 'noticias', texto: 'Te multan por usar el celular manejando y quieren llevarse tu auto al corralón.' },
  { id: 'poliza-impresa', fuente: 'noticias', texto: 'El agente te pide la póliza de seguro impresa y solo la traes en el celular.' },
  { id: 'hoy-no-circula', fuente: 'noticias', texto: 'Circulaste en un día que tu auto no circulaba por el Hoy No Circula.' },
  { id: 'verificacion-vencida', fuente: 'noticias', texto: 'Te detienen y tu auto tiene la verificación vencida.' },
  { id: 'arrancones', fuente: 'noticias', texto: 'Un amigo te invita a unos arrancones en la noche y quieres saber qué riesgos legales hay.' },
  { id: 'polarizado-escape', fuente: 'noticias', texto: 'Te detienen por traer los vidrios muy polarizados o un escape muy ruidoso.' },
  { id: 'apartar-lugar', fuente: 'noticias', texto: 'Un vecino aparta lugar en la calle con cubetas y quieres saber si es legal.' },
  { id: 'lugar-discapacidad', fuente: 'noticias', texto: 'Te estacionaste un momento en un lugar para personas con discapacidad.' },
  { id: 'doble-fila', fuente: 'noticias', texto: 'Te paraste en doble fila "solo un minuto" para bajar a alguien.' },
  { id: 'emergencia-sin-ceder', fuente: 'noticias', texto: 'No le cediste el paso a una ambulancia con la sirena prendida porque no tenías hacia dónde moverte.' },
  { id: 'area-espera-motos', fuente: 'noticias', texto: 'Te detuviste en el área de espera para bicis y motos frente al semáforo.' },
  { id: 'sin-placas-calcomania', fuente: 'noticias', texto: 'Traes el auto sin una placa o sin la calcomanía y te detiene un agente.' },
];
