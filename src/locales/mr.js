// Marathi (Devanagari). A draft: dates only, from general knowledge. Needs a native speaker's eye. Who gave the money is
// not read yet, so Gawah asks.
export default {
  id: 'mr', lang: 'mr', name: 'मराठी', scripts: ['Devanagari'],
  status: 'draft',
  days: { today: ['आज'], tomorrow: ['उद्या'], dayAfter: ['परवा'], yesterday: ['काल'] },
  // "परवा" is the day after tomorrow and the day before yesterday.
  ambiguous: ['परवा'],
  words: {
    nextWeek: ['पुढच्या आठवड्यात', 'पुढील आठवड्यात', 'पुढच्या आठवड्यापर्यंत', 'पुढचा आठवडा'],
    nextMonth: ['पुढच्या महिन्यात', 'पुढील महिन्यात', 'पुढच्या महिन्यापर्यंत', 'पुढचा महिना'],
    monthEnd: ['महिन्याच्या शेवटी', 'महिन्याअखेर', 'महिना अखेर', 'महिन्याच्या अखेरीस'],
    fullMoon: ['पौर्णिमा', 'पुढची पौर्णिमा'], newMoon: ['अमावस्या', 'पुढची अमावस्या'],
    next: ['पुढच्या', 'पुढील'], this: ['या'],
  },
  weekdays: [['रविवार'], ['सोमवार'], ['मंगळवार'], ['बुधवार'], ['गुरुवार'], ['शुक्रवार'], ['शनिवार']],
  months: [
    ['जानेवारी'], ['फेब्रुवारी'], ['मार्च'], ['एप्रिल'], ['मे'], ['जून'], ['जुलै'], ['ऑगस्ट'],
    ['सप्टेंबर'], ['ऑक्टोबर'], ['नोव्हेंबर'], ['डिसेंबर']
  ],
  dayWord: ['तारीख', 'तारखेला'], ordinal: [],
  past: ['दिले', 'घेतले', 'दिलं', 'घेतलं', 'होते', 'होता'],
  future: ['देईन', 'देणार', 'परत', 'पर्यंत', 'द्यावे लागतील'],
};
