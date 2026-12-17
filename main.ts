// Fastest Bulk IBAN Checksum Validator.
// One pass over the input bytes: spaces skipped, a-z folded through a byte
// table (digit -> 0..9, letter -> 10..35, anything else -> -1). The mod-97
// remainder is fed in rearranged order by streaming characters from position
// 4 onward first and appending the first four characters at end of line.
// The accumulator is reduced mod 97 only once it reaches 9*10^13 (still
// exact in a double after one more two-digit append), so the expensive
// modulo runs every dozen or so characters instead of every character.
import fs from 'node:fs';

const TABLE = new Int8Array(256).fill(-1);
for (let d = 0; d < 10; d++) TABLE[48 + d] = d;
for (let c = 0; c < 26; c++) {
  TABLE[65 + c] = 10 + c;
  TABLE[97 + c] = 10 + c;
}

let inPath;
let outPath;
let outDir = null;
if (process.argv[2]) {
  inPath = process.argv[2];
  outPath = process.argv[3];
} else {
  const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  const name = fs.readdirSync(inDir)[0];
  inPath = inDir + '/' + name;
  outPath = outDir + '/' + name.slice(0, -3) + '.out';
}

const buf = fs.readFileSync(inPath);
const n = buf.length;
let cap = n > 65536 ? n : 65536;
let out = Buffer.allocUnsafe(cap);
let o = 0;
let i = 0;

while (i < n) {
  let count = 0;
  let v0 = -1;
  let v1 = -1;
  let v2 = -1;
  let v3 = -1;
  let bad = 0;
  let acc = 0;

  for (;;) {
    if (i >= n) break;
    const b = buf[i++];
    if (b === 10) break;
    if (b === 32) continue;
    const v = TABLE[b];
    if (count === 0) {
      v0 = v;
      if (v < 10) {
        // First character is not an ASCII letter: XX INVALID whatever
        // follows, so jump straight to the next line.
        bad = 1;
        const j = buf.indexOf(10, i);
        i = j < 0 ? n : j + 1;
        break;
      }
    } else if (count === 1) {
      v1 = v;
      if (v < 10) {
        bad = 1;
        const j = buf.indexOf(10, i);
        i = j < 0 ? n : j + 1;
        break;
      }
    } else if (count === 2) {
      v2 = v;
      if (v < 0 || v > 9) bad = 1;
    } else if (count === 3) {
      v3 = v;
      if (v < 0 || v > 9) bad = 1;
    } else if (v < 0) {
      bad = 1;
    } else {
      acc = v < 10 ? acc * 10 + v : acc * 100 + v;
      if (acc >= 90000000000000) acc %= 97;
    }
    count++;
    if (bad || count > 34) {
      // Answer is already decided (CC is known: the first two characters
      // were letters, or we would have jumped above). Skip the rest.
      const j = buf.indexOf(10, i);
      i = j < 0 ? n : j + 1;
      break;
    }
  }

  let valid = 0;
  if (!bad && count >= 15 && count <= 34) {
    acc = acc * 100 + v0;
    if (acc >= 90000000000000) acc %= 97;
    acc = acc * 100 + v1;
    if (acc >= 90000000000000) acc %= 97;
    acc = acc * 10 + v2;
    acc = acc * 10 + v3;
    valid = acc % 97 === 1 ? 1 : 0;
  }

  if (o + 11 > cap) {
    const bigger = Buffer.allocUnsafe(cap * 2);
    out.copy(bigger, 0, 0, o);
    out = bigger;
    cap *= 2;
  }
  if (v0 >= 10 && v1 >= 10) {
    out[o++] = v0 + 55;
    out[o++] = v1 + 55;
  } else {
    out[o++] = 88; // X
    out[o++] = 88;
  }
  out[o++] = 32;
  if (valid) {
    out[o++] = 86; // V
    out[o++] = 65; // A
    out[o++] = 76; // L
    out[o++] = 73; // I
    out[o++] = 68; // D
  } else {
    out[o++] = 73; // I
    out[o++] = 78; // N
    out[o++] = 86; // V
    out[o++] = 65; // A
    out[o++] = 76; // L
    out[o++] = 73; // I
    out[o++] = 68; // D
  }
  out[o++] = 10;
}

if (outDir !== null) {
  // Clean only the contents of the output folder, never the folder itself.
  for (const f of fs.readdirSync(outDir)) {
    try {
      fs.unlinkSync(outDir + '/' + f);
    } catch {
      // A mounted or foreign entry stays; our own output is written below.
    }
  }
}
fs.writeFileSync(outPath, out.subarray(0, o));
