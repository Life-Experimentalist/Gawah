// Hindi and Hinglish written in Latin letters ("kal", "parso", "maine diye"). Spellings vary, so many are listed.
export default {
  id: 'hi-Latn', lang: 'hi', name: 'Hindi (Latin letters)', scripts: ['Latin'], always: true,
  status: 'in use',
  days: {
    today: ['aaj'],
    tomorrow: ['kal'],
    dayAfter: ['parso', 'parson', 'parsoon'],
    in3: ['narso'],
  },
  // "kal" is tomorrow and yesterday. A past verb in the sentence says yesterday, a promise says tomorrow.
  ambiguous: ['kal', 'parso', 'parson', 'parsoon', 'narso'],
  words: {
    nextWeek: ['agle hafte', 'agle week', 'agle haftey'],
    nextMonth: ['agle mahine', 'agle month'],
    monthEnd: ['mahine ke ant', 'mahine ke ant tak', 'mahine ant', 'mahine ant tak', 'mahine ke end', 'mahine ke end tak', 'mahine end', 'mahine end tak', 'mahine ke akhir', 'mahine ke akhir tak', 'mahine akhir', 'mahine akhir tak'],
    fullMoon: ['purnima', 'agli purnima', 'agle purnima', 'next purnima', 'poornima', 'agli poornima', 'next poornima', 'pournami', 'next pournami'],
    newMoon: ['amavasya', 'agli amavasya', 'next amavasya', 'amavas', 'agli amavas'],
    next: ['agle', 'agla'],
  },
  weekdays: [
    ['ravivar', 'itvar', 'itwar', 'ravivaar'], ['somvar', 'somwar', 'somvaar'], ['mangalvar', 'mangalwar', 'mangalvaar'],
    ['budhvar', 'budhwar', 'budhvaar'], ['guruvar', 'guruwar', 'brihaspativar', 'veervar', 'virvar'],
    ['shukravar', 'shukrawar', 'shukravaar'], ['shanivar', 'shaniwar', 'shanivaar'],
  ],
  months: [
    ['janvari'], ['farvari'], ['maarch'], ['april'], ['mai'], ['joon'], ['julai'], ['agast'],
    ['sitambar'], ['aktubar'], ['navambar'], ['disambar'],
  ],
  dayWord: ['tarikh', 'tareekh', 'taarikh'],
  past: ['diya', 'diye', 'liya', 'liye', 'di thi', 'le gaya', 'le liya', 'de diya', 'tha', 'thi'],
  future: ['tak', 'dunga', 'dungi', 'denge', 'dega', 'degi', 'doge', 'dena', 'dene', 'lunga', 'lungi', 'chahiye', 'wapas', 'karunga', 'karna'],
  direction: {
    tokens: {
      I: ['maine', 'mene', 'main ne', 'mainey'],
      gave: ['diye', 'diya', 'di', 'dediya', 'de diya', 'de diye'], took: ['liye', 'liya', 'li'],
      loan: ['udhaar', 'udhar', 'karz', 'loan'],
      loanGave: ['diya', 'diye', 'dunga', 'dungi', 'de diya'], loanTook: ['liya', 'liye', 'lunga', 'lungi', 'le liya'],
      giveFut: ['diya', 'diye', 'dunga', 'dungi'], takeFut: ['liya', 'liye', 'lunga', 'lungi'], loanOnly: ['udhaar', 'udhar'],
      they: ['usne', 'woh', 'wo', 'vo'], me: ['mujhe'], you: ['tum', 'aap'],
      backWord: ['wapas'], backDo: ['dena', 'do', 'chahiye', 'kar dena', 'karna'],
      owesMe: ['dena', 'dega', 'degi', 'chahiye'], futGive: ['dunga', 'dungi', 'denge'],
      backWords: ['wapas', 'return', 'repay', 'back'], backFutB: ['karunga', 'karungi', 'dunga', 'dungi', 'kar dunga', 'kar dungi'],
      lunga: ['lunga', 'lungi'],
    },
    lentStrong: ['{I}[^.!?।]*{gave}', '{loan}\\s+{loanGave}', '{giveFut}\\s+{loanOnly}'],
    borrowedStrong: ['{I}[^.!?।]*{took}', '{loan}\\s+{loanTook}', '{takeFut}\\s+{loanOnly}'],
    lentSoft: ['{backWord}\\s+{backDo}', '{me}[^.!?।]*{owesMe}', '{futGive}(?![^.!?।]*(?:wapas|return|repay|back|वापस|लौटा))'],
    borrowedSoft: ['{backWord}\\s+{backFutB}', '{lunga}'],
  },
  multipliers: {
    oneAndHalf: ['dedh', 'derh'], twoAndHalf: ['dhai', 'dhaai'],
    two: ['dugna', 'duguna', 'dugni'], three: ['tigna', 'tiguna'], half: ['aadha', 'adha', 'aadhi'],
    times: ['guna'], of: ['ka', 'ki'], what: ['jitna', 'jitne', 'utna', 'ka', 'ki'],
    notCount: ['din', 'dino', 'kaam', 'sau', 'saw', 'hazaar', 'hazar', 'hajar', 'lakh', 'lac', 'crore', 'karod', 'rupaye'],
  },
};
