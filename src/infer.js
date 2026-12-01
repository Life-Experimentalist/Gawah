// Reading between the lines, with rules. Who gave the money, and who pays it back. "Twice of what I paid".
// Each reading says how sure it is. A weak reading is only used where it cannot do harm, and anything the
// rules cannot settle is left empty and turned into a question for the person. No model is involved.

const S = String.raw;
const j = (...p) => new RegExp(p.join('|'), 'iu');

// The speaker handed money over (so the other person owes it back).
const LENT_STRONG = j(
  S`\bI(?:'ve|\s+have|\s+had|\s+just)?\s+(?:gave|given|lent|lend|loaned|loan)\b`,
  S`\bI(?:'ll|\s+will|\s+am\s+going\s+to|\s+can)\s+(?:give|lend|loan)\b`,
  S`\b(?:maine|mene|main\s+ne|mainey)\b[^.!?।]*\b(?:diye|diya|di|dediya|de\s+diya|de\s+diye)\b`,
  S`मैंने[^.!?।]*(?:दिया|दिए|दी)`,
  S`\b(?:udhaar|udhar|karz|loan)\s+(?:diya|diye|dunga|dungi|de\s+diya)\b`,
  S`उधार\s+(?:दिया|दिए|दूंगा|दूँगा|दूंगी)`,
  S`\b(?:diya|diye|dunga|dungi)\s+(?:udhaar|udhar)\b`,
  S`\b(?:he|she|they|him|her|usne|usne\s+mujhe)\b[^.!?]*\b(?:owes?|owe)\s+me\b`,
);
// The speaker received the money (so the speaker owes it back).
const BORROWED_STRONG = j(
  S`\bI(?:'ve|\s+have|\s+had|\s+just)?\s+(?:took|taken|borrowed|received)\b`,
  S`\b(?:he|she|they)\s+(?:gave|lent|loaned|handed)\s+me\b`,
  S`\b(?:maine|mene|main\s+ne|mainey)\b[^.!?।]*\b(?:liye|liya|li)\b`,
  S`मैंने[^.!?।]*(?:लिया|लिए|ली)`,
  S`\b(?:udhaar|udhar|karz|loan)\s+(?:liya|liye|lunga|lungi|le\s+liya)\b`,
  S`उधार\s+(?:लिया|लिए|लूंगा|लूँगा|लूंगी)`,
  S`\b(?:liya|liye|lunga|lungi)\s+(?:udhaar|udhar)\b`,
  S`\bI\s+owe\b`,
);
// Said about paying back. These are weaker: "pay" alone can also be wages.
const LENT_SOFT = j(
  S`\b(?:he|she|they|him|her|usne|woh|wo|vo)\b[^.!?]*\b(?:will\s+|shall\s+|can\s+|should\s+|must\s+|has\s+to\s+)?(?:pay|return|repay|give\s+back)\b[^.!?]*\bme\b`,
  S`\b(?:he|she|they)\s+(?:will|shall|should|must|has\s+to|have\s+to)\s+(?:pay|return|repay|give\s+back)\b`,
  S`\b(?:you|tum|aap)\s+(?:can|will|should|must|have\s+to|need\s+to|may)\s+(?:pay|return|repay|give\s+back)\b`,
  S`\bI\s+(?:need|want)\s+(?:it|that|this|them|the\s+money|my\s+money|the\s+amount)\b`,
  S`\bwapas\s+(?:dena|do|chahiye|kar\s+dena|karna)\b`,
  S`(?:मुझे|mujhe)\b[^.!?।]*(?:देना|देगा|देगी|चाहिए|dena|dega|degi|chahiye)`,
  S`\b(?:dunga|dungi|denge)\b(?![^.!?।]*(?:wapas|return|repay|back|वापस|लौटा))`,
);
const BORROWED_SOFT = j(
  S`\bI(?:'ll|\s+will|\s+shall|\s+am\s+going\s+to)\s+(?:pay|return|repay|give\s+back)\b`,
  S`\bwapas\s+(?:karunga|karungi|dunga|dungi|kar\s+dunga|kar\s+dungi)\b`,
  S`वापस\s+(?:करूंगा|करूँगा|करूंगी|दूंगा|दूँगा|दूंगी)`,
  S`\b(?:lunga|lungi)\b`,
);

/**
 * @returns {{dir:'speaker_lent'|'speaker_borrowed', strong:boolean}|null}
 *   speaker_lent: the speaker gave the money, the other person owes it.
 *   Returns null when nothing is said, or when the words point both ways.
 */
export function readDirection(text) {
  const t = String(text ?? '');
  const lent = LENT_STRONG.test(t) ? 2 : LENT_SOFT.test(t) ? 1 : 0;
  const borrowed = BORROWED_STRONG.test(t) ? 2 : BORROWED_SOFT.test(t) ? 1 : 0;
  if (lent && borrowed) return null;
  if (lent) return { dir: 'speaker_lent', strong: lent === 2 };
  if (borrowed) return { dir: 'speaker_borrowed', strong: borrowed === 2 };
  return null;
}

// ---- "twice of what I paid" -----------------------------------------------------------------------------
const NOT_A_COUNT = S`(?!\s*(?:day|days|din|dino|दिन|shift|work|kaam|काम|sau|saw|hazaar|hazar|hajar|lakh|lac|crore|karod|thousand|hundred|rupee|rupees|rupaye|rs|₹|सौ|हज़ार|हजार|लाख|करोड़|रुपये|रुपए))`;
const WORDS = [
  [S`(?:one\s+and\s+a\s+half|dedh|डेढ़|डेढ)\s+(?:times|guna|गुना)`, 1.5],
  [S`(?:two\s+and\s+a\s+half|dhai|dhaai|ढाई|अढ़ाई)\s+(?:times|guna|गुना)`, 2.5],
  [S`(?:one\s+and\s+a\s+half|dedh|डेढ़|डेढ)(?=\s+(?:of|ka|ki|का|की)\s+(?:what|that|jitna|utna))`, 1.5],
  [S`(?:twice|double|doubled|dugna|duguna|dugni|दुगना|दुगुना|दोगुना|दोगुनी|రెట్టింపు)`, 2],
  [S`(?:thrice|triple|tripled|tigna|tiguna|तिगुना|तीन\s+गुना)`, 3],
  [S`(?:half|aadha|adha|aadhi|आधा|आधी)(?=\s+(?:of|ka|ki|का|की))`, 0.5],
];
const OF_WHAT = S`(?:\s+(?:of|as\s+much\s+as|than)?\s*(?:what|that|the\s+amount|the\s+money|it|jitna|jitne|utna|ka|ki|का|की|जितना|उतना)\b[^\d.!?।,;]*)?`;

/** @returns {{factor:number, index:number, length:number}|null} */
export function readReference(text) {
  const t = String(text ?? '');
  for (const [pat, factor] of WORDS) {
    const m = new RegExp(S`(?<![\p{L}\d.])(?:${pat})(?![\p{L}])${NOT_A_COUNT}(${OF_WHAT})`, 'iu').exec(t);
    if (m) return { factor, index: m.index, length: m[0].length };
  }
  // "3 times what I gave" (digits, or words turned into digits)
  const m = /(?<![\p{L}\d.])(\d+(?:\.\d+)?)\s*(?:times|x|guna|गुना)(?![\p{L}])/iu.exec(t);
  if (m && Number(m[1]) > 0 && Number(m[1]) <= 20) return { factor: Number(m[1]), index: m.index, length: m[0].length };
  return null;
}

/** Remove a span from a sentence, so its words do not get read as an amount. */
export const without = (text, span) => (span ? `${text.slice(0, span.index)} ${text.slice(span.index + span.length)}` : text);
