// French. A draft: dates and a few direction phrases, from general knowledge. Needs a native speaker's eye.
export default {
  id: 'fr', lang: 'fr', name: 'Français', scripts: ['Latin'],
  status: 'draft',
  days: {
    today: ["aujourd'hui", 'ce soir'], tomorrow: ['demain'], dayAfter: ['après-demain', 'apres-demain', 'après demain'],
    yesterday: ['hier'], dayBefore: ['avant-hier', 'avant hier'],
  },
  words: {
    nextWeek: ['la semaine prochaine', 'semaine prochaine', 'la semaine suivante'],
    nextMonth: ['le mois prochain', 'mois prochain'],
    monthEnd: ['fin du mois', 'fin de mois', 'à la fin du mois', 'a la fin du mois', 'en fin de mois'],
    fullMoon: ['pleine lune', 'la prochaine pleine lune', 'prochaine pleine lune'],
    newMoon: ['nouvelle lune', 'la prochaine nouvelle lune', 'prochaine nouvelle lune'],
    next: ['prochain', 'prochaine'],
    this: ['ce', 'cette'],
  },
  weekdays: [['dimanche'], ['lundi'], ['mardi'], ['mercredi'], ['jeudi'], ['vendredi'], ['samedi']],
  months: [
    ['janvier'], ['février', 'fevrier'], ['mars'], ['avril'], ['mai'], ['juin'], ['juillet'], ['août', 'aout'],
    ['septembre'], ['octobre'], ['novembre'], ['décembre', 'decembre'],
  ],
  dayWord: [], ordinal: ['er', 'e'], dateOf: [],
  past: ['ai donné', 'ai prêté', 'ai emprunté', 'ai payé', 'a donné', 'a prêté', 'a payé', 'hier', 'ai reçu', 'ai pris'],
  future: ['donnerai', 'paierai', 'rendrai', 'rembourserai', 'devra', 'doit', "jusqu'à", 'avant', 'pour le'],
  direction: {
    tokens: {},
    phrases: {
      lentStrong: ["j'ai prêté", 'je lui ai prêté', 'je lui ai donné', 'je lui prête', 'je lui prêterai'],
      borrowedStrong: ["il m'a prêté", "elle m'a prêté", "ils m'ont prêté", "j'ai emprunté", 'je lui dois', "il m'a donné", "elle m'a donné"],
      lentSoft: ['il me doit', 'elle me doit', 'ils me doivent', 'il me rendra', 'il me paiera', 'il doit me rendre'],
      borrowedSoft: ['je lui rendrai', 'je le rendrai', 'je rembourserai', 'je paierai'],
    },
  },
  multipliers: {
    two: ['le double', 'double', 'deux fois'], three: ['le triple', 'triple', 'trois fois'], half: ['la moitié'],
    times: ['fois'], of: ['de'], what: ['ce que', 'ce'],
    notCount: ['jour', 'jours', 'cent', 'mille', 'roupies', 'euros'],
  },
};
