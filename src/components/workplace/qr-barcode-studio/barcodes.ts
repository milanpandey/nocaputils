// Pure TypeScript vector SVG encoders for Code 128 (Set B), EAN-13, and UPC-A.

export type BarcodeFormat = "code128" | "ean13" | "upca";

// Standard Code 128 bar/space width patterns (index 0..106)
const CODE128_PATTERNS: readonly string[] = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312",
  "132212", "221213", "221312", "231212", "112232", "122132", "122231", "113222",
  "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131",
  "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321",
  "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121",
  "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321",
  "331121", "312113", "312311", "332111", "314111", "221411", "431111", "111224",
  "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114",
  "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112",
  "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113",
  "114311", "411113", "411311", "113141", "114131", "311141", "411131", "211412",
  "211214", "211232", "2331112",
];

// EAN-13 digit encoding tables
const EAN_L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const EAN_G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const EAN_R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
const EAN_PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

export function computeEan13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = Number(first12[i]);
    sum += i % 2 === 0 ? d : d * 3;
  }
  return (10 - (sum % 10)) % 10;
}

export function computeUpcaCheckDigit(first11: string): number {
  let sum = 0;
  for (let i = 0; i < 11; i++) {
    const d = Number(first11[i]);
    sum += i % 2 === 0 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function bitsToSvg(bits: string, label: string, fg: string, bg: string, barHeight = 96, moduleW = 2): string {
  const quiet = 10;
  const totalW = (bits.length + quiet * 2) * moduleW;
  const totalH = barHeight + 34;
  const rects: string[] = [];

  let i = 0;
  while (i < bits.length) {
    if (bits[i] === "1") {
      let j = i;
      while (j < bits.length && bits[j] === "1") j++;
      rects.push(`<rect x="${(quiet + i) * moduleW}" y="10" width="${(j - i) * moduleW}" height="${barHeight}" fill="${escapeXml(fg)}"/>`);
      i = j;
    } else {
      i++;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" role="img" aria-label="Barcode ${escapeXml(label)}">
  <rect width="${totalW}" height="${totalH}" fill="${escapeXml(bg)}"/>
  ${rects.join("\n  ")}
  <text x="${totalW / 2}" y="${barHeight + 27}" text-anchor="middle" font-family="monospace" font-size="14" font-weight="700" fill="${escapeXml(fg)}">${escapeXml(label)}</text>
</svg>`;
}

export function encodeCode128Svg(text: string, fg = "#111111", bg = "#FFFFFF"): { svg: string; value: string } {
  if (!text) throw new Error("Enter text to encode as Code 128.");
  const values: number[] = [104]; // Start Code B
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 32 || code > 126) {
      throw new Error(`Code 128 Set B supports printable ASCII (32-126). Invalid character: "${text[i]}"`);
    }
    values.push(code - 32);
  }
  let checksum = values[0];
  for (let i = 1; i < values.length; i++) {
    checksum += values[i] * i;
  }
  values.push(checksum % 103);
  values.push(106); // Stop

  let bits = "";
  for (const v of values) {
    const pattern = CODE128_PATTERNS[v];
    for (let p = 0; p < pattern.length; p++) {
      bits += (p % 2 === 0 ? "1" : "0").repeat(Number(pattern[p]));
    }
  }
  return { svg: bitsToSvg(bits, text, fg, bg), value: text };
}

export function encodeEan13Svg(raw: string, fg = "#111111", bg = "#FFFFFF"): { svg: string; value: string } {
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 12 && digits.length !== 13) {
    throw new Error("EAN-13 requires 12 digits (check digit auto-computed) or 13 digits.");
  }
  const base12 = digits.slice(0, 12);
  const check = computeEan13CheckDigit(base12);
  const full13 = `${base12}${check}`;

  const first = Number(full13[0]);
  const parity = EAN_PARITY[first];
  let bits = "101"; // left guard
  for (let i = 0; i < 6; i++) {
    const d = Number(full13[i + 1]);
    bits += parity[i] === "L" ? EAN_L[d] : EAN_G[d];
  }
  bits += "01010"; // center guard
  for (let i = 7; i < 13; i++) {
    bits += EAN_R[Number(full13[i])];
  }
  bits += "101"; // right guard

  return { svg: bitsToSvg(bits, full13, fg, bg, 96, 2.5), value: full13 };
}

export function encodeUpcaSvg(raw: string, fg = "#111111", bg = "#FFFFFF"): { svg: string; value: string } {
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 11 && digits.length !== 12) {
    throw new Error("UPC-A requires 11 digits (check digit auto-computed) or 12 digits.");
  }
  const base11 = digits.slice(0, 11);
  const check = computeUpcaCheckDigit(base11);
  const full12 = `${base11}${check}`;
  const asEan13 = `0${full12}`;
  const res = encodeEan13Svg(asEan13, fg, bg);
  return { svg: res.svg.replace(asEan13, full12), value: full12 };
}

export function generateBarcodeSvg(
  format: BarcodeFormat,
  input: string,
  fg: string,
  bg: string
): { svg: string; value: string } {
  if (format === "ean13") return encodeEan13Svg(input, fg, bg);
  if (format === "upca") return encodeUpcaSvg(input, fg, bg);
  return encodeCode128Svg(input, fg, bg);
}
