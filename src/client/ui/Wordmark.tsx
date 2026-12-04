// The name in both scripts, each hanging from a headline bar. The Latin letters are drawn the
// Devanagari way, as "isro" is in the ISRO logo: one bar on top, a small gap, flat and slanted cuts.

// Units: the bar runs from y 30 to 47, letters stand between 56 and 132, tails reach 164.
const LETTERS = [
  // g
  'M18 56H74V146Q74 164 56 164H24L10 148H52V132H18Q0 132 0 114V74Q0 56 18 56ZM24 74Q20 74 20 78V110Q20 114 24 114H52V74Z',
  // a
  'M12 56H52Q70 56 70 74V132H18Q0 132 0 114V104Q0 86 18 86H48V74H0ZM22 101Q20 101 20 103V114Q20 116 22 116H48V101Z',
  // w
  'M0 56H20V114H43V68L65 56V114H86V56H108V114Q108 132 90 132H18Q0 132 0 114Z',
  // a
  'M12 56H52Q70 56 70 74V132H18Q0 132 0 114V104Q0 86 18 86H48V74H0ZM22 101Q20 101 20 103V114Q20 116 22 116H48V101Z',
  // h, whose tall stem crosses the bar as a vowel sign would
  'M0 12L20 0V56H52Q70 56 70 74V132H48V74H20V132H0Z',
];
const AT = [10, 96, 178, 298, 380];

export function Wordmark() {
  return (
    <svg className="wordmark" viewBox="0 0 844 164" role="img" aria-label="Gawah गवाह">
      <g className="deva">
        <text x="5" y="132" fontSize="159" textLength="342" lengthAdjust="spacingAndGlyphs" lang="hi">गवाह</text>
        <rect y="30" width="352" height="17" />
      </g>
      <g transform="translate(384 0)" fill="currentColor">
        <rect y="30" width="460" height="17" />
        {LETTERS.map((d, i) => <path key={AT[i]} d={d} transform={`translate(${AT[i]} 0)`} fillRule="evenodd" />)}
      </g>
    </svg>
  );
}
