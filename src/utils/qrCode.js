/**
 * Pure-JS zero-dependency QR Code generator (Byte mode, ECC Level M, Versions 1–6).
 * Generates real ISO/IEC 18004 scannable QR matrices for URLs up to 106 bytes.
 */

// GF(256) exp & log tables for primitive polynomial 0x11d
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
}

function rsPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// Capacity & EC table for Error Correction Level M, versions 1–6
// [maxBytes, totalDataCodewords, ecPerBlock, blocks]
const VERSION_M = {
  1: { maxBytes: 14, dataLen: 16, ecPerBlock: 10, blocks: 1, align: [] },
  2: { maxBytes: 26, dataLen: 28, ecPerBlock: 16, blocks: 1, align: [6, 18] },
  3: { maxBytes: 42, dataLen: 44, ecPerBlock: 26, blocks: 1, align: [6, 22] },
  4: { maxBytes: 62, dataLen: 64, ecPerBlock: 18, blocks: 2, align: [6, 26] },
  5: { maxBytes: 84, dataLen: 86, ecPerBlock: 24, blocks: 2, align: [6, 30] },
  6: { maxBytes: 106, dataLen: 108, ecPerBlock: 16, blocks: 4, align: [6, 34] }
};

function chooseVersion(byteLen) {
  for (let v = 1; v <= 6; v++) {
    if (byteLen <= VERSION_M[v].maxBytes) return v;
  }
  throw new Error('QR payload too long (max 106 bytes).');
}

function encodeBytes(text) {
  const bytes = new TextEncoder().encode(text);
  const version = chooseVersion(bytes.length);
  const spec = VERSION_M[version];

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  // Mode indicator: Byte = 0100
  pushBits(0b0100, 4);
  // Character count (8 bits for versions 1–9)
  pushBits(bytes.length, 8);
  // Data bytes
  for (const b of bytes) pushBits(b, 8);
  // Terminator (up to 4 zeros)
  const totalDataBits = spec.dataLen * 8;
  for (let i = 0; i < 4 && bits.length < totalDataBits; i++) bits.push(0);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(spec.dataLen);
  let idx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    data[idx++] = val;
  }
  const padBytes = [0xec, 0x11];
  let p = 0;
  while (idx < spec.dataLen) {
    data[idx++] = padBytes[p % 2];
    p++;
  }

  // Split into blocks & compute Reed-Solomon EC codewords
  const blockSize = Math.floor(spec.dataLen / spec.blocks);
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < spec.blocks; b++) {
    const start = b * blockSize;
    const chunk = data.slice(start, start + blockSize);
    dataBlocks.push(chunk);
    ecBlocks.push(rsEncode(chunk, spec.ecPerBlock));
  }

  // Interleave
  const finalBytes = [];
  for (let i = 0; i < blockSize; i++) {
    for (let b = 0; b < spec.blocks; b++) finalBytes.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) finalBytes.push(ecBlocks[b][i]);
  }

  return { version, spec, codewords: finalBytes };
}

function makeMatrix(size) {
  return Array.from({ length: size }, () => new Int8Array(size).fill(-1));
}

function placeFinder(m, row, col) {
  const size = m.length;
  for (let r = -1; r <= 7; r++) {
    for (let c = -1; c <= 7; c++) {
      const rr = row + r;
      const cc = col + c;
      if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
      const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
      const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      m[rr][cc] = inOuter && (isBorder || isCenter) ? 1 : 0;
    }
  }
}

function placeAlignment(m, rCenter, cCenter) {
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const rr = rCenter + r;
      const cc = cCenter + c;
      if (m[rr][cc] !== -1) return; // don't overlap finder
      const isEdge = Math.abs(r) === 2 || Math.abs(c) === 2;
      const isDot = r === 0 && c === 0;
      m[rr][cc] = isEdge || isDot ? 1 : 0;
    }
  }
}

function computeFormatBits(mask) {
  // EC level M = 00
  const data = (0b00 << 3) | mask;
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function reserveFormat(m) {
  const size = m.length;
  for (let i = 0; i <= 8; i++) {
    if (m[8][i] === -1) m[8][i] = 0;
    if (m[i][8] === -1) m[i][8] = 0;
  }
  for (let i = 0; i < 8; i++) {
    if (m[8][size - 1 - i] === -1) m[8][size - 1 - i] = 0;
    if (m[size - 1 - i][8] === -1) m[size - 1 - i][8] = 0;
  }
  m[size - 8][8] = 1; // dark module
}

function applyFormat(m, mask) {
  const size = m.length;
  const bits = computeFormatBits(mask);
  const getBit = (idx) => (bits >>> idx) & 1;

  for (let i = 0; i < 6; i++) m[8][i] = getBit(14 - i);
  m[8][7] = getBit(8);
  m[8][8] = getBit(7);
  m[7][8] = getBit(6);
  for (let i = 0; i < 6; i++) m[5 - i][8] = getBit(5 - i);

  for (let i = 0; i < 8; i++) m[8][size - 1 - i] = getBit(i);
  for (let i = 0; i < 7; i++) m[size - 1 - i][8] = getBit(14 - i);
}

export function generateQrMatrix(text) {
  const { version, spec, codewords } = encodeBytes(text);
  const size = 21 + (version - 1) * 4;
  const base = makeMatrix(size);

  placeFinder(base, 0, 0);
  placeFinder(base, 0, size - 7);
  placeFinder(base, size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const bit = i % 2 === 0 ? 1 : 0;
    if (base[6][i] === -1) base[6][i] = bit;
    if (base[i][6] === -1) base[i][6] = bit;
  }

  // Alignment patterns
  if (spec.align.length > 0) {
    for (const r of spec.align) {
      for (const c of spec.align) {
        if (base[r][c] === -1) placeAlignment(base, r, c);
      }
    }
  }

  reserveFormat(base);

  // Mask predicate (pattern 0: (r + c) % 2 === 0 — crisp & reliable)
  const mask = 0;
  const dataBits = [];
  for (const byte of codewords) {
    for (let i = 7; i >= 0; i--) dataBits.push((byte >>> i) & 1);
  }

  let bitIdx = 0;
  let goingUp = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--; // skip vertical timing column
    for (let step = 0; step < size; step++) {
      const r = goingUp ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (base[r][c] !== -1) continue;
        const rawBit = bitIdx < dataBits.length ? dataBits[bitIdx++] : 0;
        const masked = (r + c) % 2 === 0 ? rawBit ^ 1 : rawBit;
        base[r][c] = masked;
      }
    }
    goingUp = !goingUp;
  }

  applyFormat(base, mask);
  return base;
}

export function renderQrToCanvas(canvas, text, { size = 280, margin = 4, dark = '#08142B', light = '#FFFFFF' } = {}) {
  const matrix = generateQrMatrix(text);
  const count = matrix.length;
  const total = count + margin * 2;
  const cell = Math.max(2, Math.floor(size / total));
  const actual = cell * total;

  canvas.width = actual;
  canvas.height = actual;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, actual, actual);
  ctx.fillStyle = dark;

  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (matrix[r][c] === 1) {
        ctx.fillRect((c + margin) * cell, (r + margin) * cell, cell, cell);
      }
    }
  }
}
