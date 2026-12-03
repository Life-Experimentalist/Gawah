// Convert Unicode decimal digits to ASCII so numeric inputs work with native keyboards.
export function asciiDigits(value) {
  return String(value ?? '').replace(/\p{Nd}/gu, (digit) => {
    const codePoint = digit.codePointAt(0);
    let zero = codePoint;
    while (zero > codePoint - 9 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--;
    return String(codePoint - zero);
  }).replace(/[^\d]/g, '');
}
