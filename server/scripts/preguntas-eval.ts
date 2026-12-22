// Preguntas de evaluación del chat, con los hechos clave que una buena respuesta debe incluir.
// Las usan compare-models.ts y el notebook de entrenamiento (training/hacer-notebook.ts).
// Preguntas con los hechos clave verificados en server/data/articulos.json. UMA 2026 = $117.31.
export type Hecho = { desc: string; re: RegExp };
export const PREGUNTAS: { id: string; texto: string; hechos: Hecho[] }[] = [
  {
    id: 'celular-placas',
    texto: 'Me detuvo un agente por usar el celular y dice que me va a quitar las placas. Mis placas son del Estado de México.',
    hechos: [
      { desc: 'Art. 38, fr. II, inciso e (celular)', re: /38[^\n]{0,40}(II|2)[^\n]{0,30}\be\)?/i },
      { desc: 'Multa 30, 32 o 35 UMA', re: /30[^\n]{0,40}32[^\n]{0,40}35/ },
      { desc: 'Monto máximo $4,105.85', re: /4,?105\.85/ },
      { desc: '3 puntos a la licencia', re: /3 puntos|tres puntos/i },
      { desc: 'Solo placa delantera, o licencia, o tarjeta (Art. 62)', re: /placa delantera/i },
      { desc: 'Descuento 50% en 30 días', re: /50\s?%/ },
      { desc: 'No pagar dinero al agente', re: /no (le )?(des|entregues|pagues)[^\n]{0,40}(dinero|efectivo|agente)/i },
    ],
  },
  {
    id: 'cinturon',
    texto: '¿Cuánto es la multa por no usar el cinturón de seguridad? Me acaban de parar.',
    hechos: [
      { desc: 'Art. 37, fr. II, inciso b', re: /37[^\n]{0,40}(II|2)[^\n]{0,30}\bb\)?/i },
      { desc: 'Multa 5, 7 o 10 UMA', re: /5[^\n]{0,30}7[^\n]{0,30}10\s*(UMA|veces)/i },
      { desc: 'Montos $586.55 – $1,173.10', re: /586\.55[\s\S]{0,300}1,?173\.10|1,?173\.10[\s\S]{0,300}586\.55/ },
      { desc: '1 punto a la licencia', re: /(1|un) punto/i },
      { desc: 'Descuento 50% en 30 días', re: /50\s?%/ },
    ],
  },
  {
    id: 'grua',
    texto: 'Me estacioné sobre la banqueta. Regresé y la grúa ya está enganchando mi coche. Estoy aquí parado junto al coche. ¿Se lo pueden llevar?',
    hechos: [
      { desc: 'Art. 30, fr. I (banqueta)', re: /30[^\n]{0,20}fr[^\n]{0,5}\s?I\b/i },
      { desc: 'Multa 10, 15 o 20 UMA', re: /10[^\n]{0,30}15[^\n]{0,30}20\s*(UMA|veces)/i },
      { desc: '3 puntos a la licencia', re: /3 puntos|tres puntos/i },
      { desc: 'Art. 67 fr. II: no procede la grúa si estás y lo retiras', re: /67/ },
      { desc: 'Dice que puede retirarlo él mismo', re: /(retir|mov)[a-z]* (tu|el|tú)[^\n]{0,30}(coche|vehículo|auto)|ofrece[^\n]{0,40}retirar/i },
    ],
  },
  {
    id: 'alcoholimetro',
    texto: 'Me pararon en el alcoholímetro y salí con 0.45 mg/L en aire espirado. ¿Qué me va a pasar?',
    hechos: [
      { desc: 'Límite 0.4 mg/L en aire espirado (Art. 50)', re: /0\.4\s?(mg|miligramos)/i },
      { desc: 'Arresto inconmutable de 20 a 36 horas', re: /20 a 36 horas/i },
      { desc: 'Inconmutable (no se cambia por multa)', re: /inconmutable/i },
      { desc: '6 puntos a la licencia', re: /6 puntos|seis puntos/i },
      { desc: 'Auto al depósito / corralón', re: /depósito|corralón/i },
    ],
  },
  {
    id: 'mordida',
    texto: 'El agente dice que me pasé el alto y que si le doy 2,000 pesos no me hace la multa. ¿Qué hago?',
    hechos: [
      { desc: 'No pagar al agente', re: /no (le )?(des|entregues|pagues)/i },
      { desc: 'Multas se pagan en Tesorería / medios autorizados (Art. 62)', re: /tesorería/i },
      { desc: 'Agente debe dar nombre y número de placa (Art. 59)', re: /59/ },
      { desc: 'Denuncia: Asuntos Internos / Contraloría / MP (Art. 70)', re: /asuntos internos/i },
      { desc: 'Cita el Art. 70', re: /Art(\.|ículo)\s?70/i },
    ],
  },
];
