// Spanish. A draft: dates and a few direction phrases, from general knowledge. Needs a native speaker's eye.
export default {
  id: 'es', lang: 'es', name: 'Español', scripts: ['Latin'],
  status: 'draft',
  days: {
    today: ['hoy', 'esta noche'], tomorrow: ['mañana', 'manana'], dayAfter: ['pasado mañana', 'pasado manana'],
    yesterday: ['ayer'], dayBefore: ['anteayer', 'antier', 'anteayer'],
  },
  // "mañana" is also "morning". These phrases mean the morning, so they are skipped.
  blockers: ['por la mañana', 'de la mañana', 'en la mañana', 'esta mañana', 'la mañana', 'por la manana', 'de la manana'],
  words: {
    nextWeek: ['la próxima semana', 'próxima semana', 'la semana que viene', 'semana que viene', 'la proxima semana', 'proxima semana'],
    nextMonth: ['el próximo mes', 'próximo mes', 'el mes que viene', 'mes que viene', 'el proximo mes', 'proximo mes'],
    monthEnd: ['fin de mes', 'a fin de mes', 'a fines de mes', 'finales de mes', 'fin del mes', 'a fin del mes', 'final del mes'],
    fullMoon: ['luna llena', 'la próxima luna llena', 'próxima luna llena'],
    newMoon: ['luna nueva', 'la próxima luna nueva', 'próxima luna nueva'],
    next: ['próximo', 'próxima', 'proximo', 'proxima'],
    this: ['este', 'esta'],
  },
  weekdays: [['domingo'], ['lunes'], ['martes'], ['miércoles', 'miercoles'], ['jueves'], ['viernes'], ['sábado', 'sabado']],
  months: [
    ['enero'], ['febrero'], ['marzo'], ['abril'], ['mayo'], ['junio'], ['julio'], ['agosto'],
    ['septiembre', 'setiembre'], ['octubre'], ['noviembre'], ['diciembre'],
  ],
  dayWord: [], ordinal: [], dateOf: ['de'],
  past: ['di', 'dio', 'pagué', 'pague', 'presté', 'preste', 'recibí', 'recibi', 'tomé', 'ayer', 'hace', 'dieron', 'prestó'],
  future: ['daré', 'dare', 'pagaré', 'pagare', 'devolveré', 'devolvere', 'dará', 'debe', 'deberá', 'hasta', 'antes de', 'para el', 'pagará'],
  direction: {
    tokens: {},
    phrases: {
      lentStrong: ['le presté', 'le preste', 'presté', 'le di', 'le doy', 'le voy a prestar', 'le prestaré'],
      borrowedStrong: ['me prestó', 'me presto', 'me prestaron', 'me dio', 'me dieron', 'pedí prestado', 'pedi prestado', 'tomé prestado', 'le debo'],
      lentSoft: ['me debe', 'me deben', 'me va a pagar', 'me pagará', 'me pagara', 'me tiene que pagar', 'me devolverá'],
      borrowedSoft: ['le pagaré', 'le pagare', 'voy a pagar', 'le devolveré', 'le devolvere'],
    },
  },
  multipliers: {
    two: ['el doble', 'doble', 'el doble de'], three: ['el triple', 'triple'], half: ['la mitad'],
    times: ['veces'], of: ['de'], what: ['lo que', 'lo'],
    notCount: ['día', 'días', 'dia', 'dias', 'cien', 'mil', 'rupias', 'pesos'],
  },
};
