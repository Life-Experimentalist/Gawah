// English. Used as the model for every other pack: copy this file, change the words, keep the keys.
// Words are plain lists. Spaces inside a phrase match any run of spaces. List every spelling you want read.
export default {
  id: 'en', lang: 'en', name: 'English', scripts: ['Latin'], always: true,
  status: 'in use', // covered by tests with real sentences
  // When something happens. Longest phrases win, so "day after tomorrow" is never read as "tomorrow".
  days: {
    today: ['today', 'tonight'],
    tomorrow: ['tomorrow'],
    dayAfter: ['day after tomorrow', 'day after'],
    yesterday: ['yesterday'],
    dayBefore: ['day before yesterday'],
  },
  words: {
    nextWeek: ['next week'],
    nextMonth: ['next month'],
    monthEnd: ['end of the month', 'end of month', 'the end of the month', 'month end', 'monthend'],
    fullMoon: ['next full moon', 'the next full moon', 'full moon'],
    newMoon: ['next new moon', 'the next new moon', 'new moon'],
    next: ['next'],
    this: ['this'],
  },
  weekdays: [ // Sunday first
    ['sunday', 'sun'], ['monday', 'mon'], ['tuesday', 'tue', 'tues'], ['wednesday', 'wed'],
    ['thursday', 'thu', 'thur', 'thurs'], ['friday', 'fri'], ['saturday', 'sat'],
  ],
  months: [
    ['january', 'jan'], ['february', 'feb'], ['march', 'mar'], ['april', 'apr'], ['may'], ['june', 'jun'],
    ['july', 'jul'], ['august', 'aug'], ['september', 'sep', 'sept'], ['october', 'oct'], ['november', 'nov'], ['december', 'dec'],
  ],
  dayWord: [], // a word that follows a day number, like Hindi "tarikh" in "5 tarikh"
  ordinal: ['st', 'nd', 'rd', 'th'], ordinalDay: true, // "5th" alone is a day of the month
  dateOf: ['of'], // "5th of March"
  // Words that put a verb in the past or the future. A date after a past verb says when it happened.
  past: ['gave', 'given', 'paid', 'lent', 'took', 'taken', 'borrowed', 'got', 'sent', 'handed', 'ago'],
  future: ['will', 'shall', 'can', 'should', 'must', 'need', 'by', 'before', 'until', 'till', 'return', 'repay', 'pay', 'due'],
  // Who gave the money. Each template is a regular expression; {name} is replaced by the words listed in `tokens`.
  direction: {
    tokens: {
      I: ['I'], aux: ['have', 'had', 'just'], fut: ['will', 'am going to', 'can'], futB: ['will', 'shall', 'am going to'],
      gave: ['gave', 'given', 'lent', 'lend', 'loaned', 'loan'], give: ['give', 'lend', 'loan'],
      took: ['took', 'taken', 'borrowed', 'received'], theyGave: ['gave', 'lent', 'loaned', 'handed'],
      they: ['he', 'she', 'they', 'him', 'her'], me: ['me'], you: ['you'], owe: ['owe', 'owes'],
      pay: ['pay', 'return', 'repay', 'give back'],
      modal: ['will', 'shall', 'should', 'must', 'can', 'may', 'has to', 'have to', 'need to'],
      need: ['need', 'want'], thing: ['it', 'that', 'this', 'them', 'the money', 'my money', 'the amount'],
    },
    lentStrong: [
      "{I}(?:'ve|\\s+{aux})?\\s+{gave}",
      "{I}(?:'ll|\\s+{fut})\\s+{give}",
      '{they}[^.!?]*{owe}\\s+{me}',
    ],
    borrowedStrong: [
      "{I}(?:'ve|\\s+{aux})?\\s+{took}",
      '{they}\\s+{theyGave}\\s+{me}',
      '{I}\\s+{owe}',
    ],
    lentSoft: [
      '{they}[^.!?]*{pay}[^.!?]*{me}',
      '{they}\\s+{modal}\\s+{pay}',
      '{you}\\s+{modal}\\s+{pay}',
      '{I}\\s+{need}\\s+{thing}',
    ],
    borrowedSoft: [
      "{I}(?:'ll|\\s+{futB})\\s+{pay}",
    ],
  },
  // Favours and swaps, with no money: "I owe you one", "I'll fix your bike if you drive me to the station".
  // `iDo` and `youDo` are the words that start what the speaker (or the other person) will do. In a language where the verb
  // comes last (order 'SOV'), they are the verb endings that finish it. A clause with a number or a money word is not a favour.
  favour: {
    order: 'SVO',
    iouMe: ['i owe you one', 'i owe you a favour', 'i owe you a favor', 'i owe you big time', 'i owe you big', 'i owe you a lot', 'owe you one'],
    iouYou: ['you owe me one', 'you owe me a favour', 'you owe me a favor', 'he owes me one', 'she owes me one', 'they owe me one', 'he owes me a favour', 'she owes me a favour', 'he owes me a favor', 'she owes me a favor'],
    cue: ['favour', 'favor', 'favours', 'favors', 'help', 'a hand', 'as a favour', 'as a favor', 'no charge', 'free of charge', 'for free', 'for you', 'for me', 'in return', 'in exchange', 'swap', 'trade'],
    iDo: ['i will', "i'll", 'i shall', 'i can', 'i am going to', "i'm going to", 'let me', 'i would', "i'd", 'if i'],
    youDo: ['you will', "you'll", 'you shall', 'you can', 'you should', 'you must', 'you have to', 'you need to', 'you are going to', "you're going to", 'if you', "you'd", 'you would', 'want you to', 'need you to', 'ask you to'],
    swap: ['in return', 'in exchange', 'in turn', 'in exchange for', 'in return for', 'and then', 'so that'],
    join: ['and', 'but', 'then', 'while', 'so', 'or', 'if', 'when', 'also'],
    subjects: ['i', 'you', 'we', 'he', 'she', 'they'],
    money: ['pay', 'paid', 'paying', 'payment', 'money', 'cash', 'rupee', 'rupees', 'rs', 'loan', 'loans', 'repay', 'refund', 'cost', 'price', 'fee', 'fees', 'salary', 'wages', 'wage', 'interest', 'deposit', 'advance', 'upi', 'bank', 'credit', 'debt', 'dollar', 'dollars'],
  },
  // "twice of what I paid", "one and a half times"
  multipliers: {
    oneAndHalf: ['one and a half', 'one and half'], twoAndHalf: ['two and a half', 'two and half'],
    two: ['twice', 'double', 'doubled'], three: ['thrice', 'triple', 'tripled'], half: ['half'],
    times: ['times', 'x'], of: ['of', 'as much as', 'than'],
    what: ['what', 'that', 'the amount', 'the money', 'it'],
    notCount: ['day', 'days', 'shift', 'work', 'rupee', 'rupees', 'rs', '₹', 'hundred', 'thousand', 'lakh', 'lac', 'crore'],
  },
};
