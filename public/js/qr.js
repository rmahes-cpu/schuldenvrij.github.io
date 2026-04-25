const VERSION = 5;
const SIZE = 17 + VERSION * 4;
const DATA_CODEWORDS = 108;
const ERROR_CODEWORDS = 26;

const ALIGNMENT_POSITIONS = [6, 30];

export function createQrSvg(text) {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > 106) {
    throw new Error("QR URL is too long");
  }

  const dataCodewords = encodeData(bytes);
  const errorCodewords = reedSolomonRemainder(dataCodewords, ERROR_CODEWORDS);
  const codewords = [...dataCodewords, ...errorCodewords];
  const bits = codewords.flatMap((codeword) => bitsOf(codeword, 8));

  let best = null;
  for (let mask = 0; mask < 8; mask += 1) {
    const qr = drawQr(bits, mask);
    const penalty = calculatePenalty(qr.modules);
    if (!best || penalty < best.penalty) best = { ...qr, penalty };
  }

  return matrixToSvg(best.modules);
}

function encodeData(bytes) {
  const bits = [
    ...bitsOf(0b0100, 4),
    ...bitsOf(bytes.length, 8),
    ...[...bytes].flatMap((byte) => bitsOf(byte, 8))
  ];

  const capacityBits = DATA_CODEWORDS * 8;
  const terminator = Math.min(4, capacityBits - bits.length);
  for (let i = 0; i < terminator; i += 1) bits.push(0);
  while (bits.length % 8) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    codewords.push(bits.slice(i, i + 8).reduce((value, bit) => (value << 1) | bit, 0));
  }
  for (let pad = 0; codewords.length < DATA_CODEWORDS; pad += 1) {
    codewords.push(pad % 2 === 0 ? 0xec : 0x11);
  }
  return codewords;
}

function drawQr(bits, mask) {
  const modules = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
  const reserved = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));

  drawFunctionPatterns(modules, reserved);

  let bitIndex = 0;
  let upward = true;
  for (let right = SIZE - 1; right >= 1; right -= 2) {
    if (right === 6) right -= 1;
    for (let vertical = 0; vertical < SIZE; vertical += 1) {
      const y = upward ? SIZE - 1 - vertical : vertical;
      for (let column = 0; column < 2; column += 1) {
        const x = right - column;
        if (reserved[y][x]) continue;
        const bit = bits[bitIndex] || 0;
        modules[y][x] = Boolean(bit) !== maskApplies(mask, x, y);
        bitIndex += 1;
      }
    }
    upward = !upward;
  }

  drawFormatBits(modules, reserved, mask);
  return { modules, reserved };
}

function drawFunctionPatterns(modules, reserved) {
  drawFinder(modules, reserved, 0, 0);
  drawFinder(modules, reserved, SIZE - 7, 0);
  drawFinder(modules, reserved, 0, SIZE - 7);

  for (let i = 0; i < SIZE; i += 1) {
    if (!reserved[6][i]) setFunctionModule(modules, reserved, i, 6, i % 2 === 0);
    if (!reserved[i][6]) setFunctionModule(modules, reserved, 6, i, i % 2 === 0);
  }

  for (const y of ALIGNMENT_POSITIONS) {
    for (const x of ALIGNMENT_POSITIONS) {
      if (reserved[y][x]) continue;
      drawAlignment(modules, reserved, x, y);
    }
  }

  setFunctionModule(modules, reserved, 8, SIZE - 8, true);

  for (let i = 0; i < 9; i += 1) {
    reserve(reserved, 8, i);
    reserve(reserved, i, 8);
    reserve(reserved, SIZE - 1 - i, 8);
    reserve(reserved, 8, SIZE - 1 - i);
  }
}

function drawFinder(modules, reserved, left, top) {
  for (let y = -1; y <= 7; y += 1) {
    for (let x = -1; x <= 7; x += 1) {
      const xx = left + x;
      const yy = top + y;
      if (xx < 0 || yy < 0 || xx >= SIZE || yy >= SIZE) continue;
      const dark = x >= 0 && x <= 6 && y >= 0 && y <= 6
        && (x === 0 || x === 6 || y === 0 || y === 6 || (x >= 2 && x <= 4 && y >= 2 && y <= 4));
      setFunctionModule(modules, reserved, xx, yy, dark);
    }
  }
}

function drawAlignment(modules, reserved, centerX, centerY) {
  for (let y = -2; y <= 2; y += 1) {
    for (let x = -2; x <= 2; x += 1) {
      const dark = Math.max(Math.abs(x), Math.abs(y)) !== 1;
      setFunctionModule(modules, reserved, centerX + x, centerY + y, dark);
    }
  }
}

function drawFormatBits(modules, reserved, mask) {
  const bits = formatBits(mask);

  for (let i = 0; i <= 5; i += 1) setFunctionModule(modules, reserved, 8, i, getBit(bits, i));
  setFunctionModule(modules, reserved, 8, 7, getBit(bits, 6));
  setFunctionModule(modules, reserved, 8, 8, getBit(bits, 7));
  setFunctionModule(modules, reserved, 7, 8, getBit(bits, 8));
  for (let i = 9; i < 15; i += 1) setFunctionModule(modules, reserved, 14 - i, 8, getBit(bits, i));

  for (let i = 0; i < 8; i += 1) setFunctionModule(modules, reserved, SIZE - 1 - i, 8, getBit(bits, i));
  for (let i = 8; i < 15; i += 1) setFunctionModule(modules, reserved, 8, SIZE - 15 + i, getBit(bits, i));
  setFunctionModule(modules, reserved, 8, SIZE - 8, true);
}

function formatBits(mask) {
  let data = (0b01 << 3) | mask;
  let remainder = data;
  for (let i = 0; i < 10; i += 1) {
    remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  }
  return ((data << 10) | remainder) ^ 0x5412;
}

function reedSolomonRemainder(data, degree) {
  const generator = reedSolomonGenerator(degree);
  const result = Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ result.shift();
    result.push(0);
    generator.forEach((coefficient, index) => {
      result[index] ^= gfMultiply(coefficient, factor);
    });
  }
  return result;
}

function reedSolomonGenerator(degree) {
  let result = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = Array(result.length + 1).fill(0);
    result.forEach((coefficient, index) => {
      next[index] ^= gfMultiply(coefficient, 1);
      next[index + 1] ^= gfMultiply(coefficient, gfPow(2, i));
    });
    result = next;
  }
  return result.slice(1);
}

function gfPow(value, power) {
  let result = 1;
  for (let i = 0; i < power; i += 1) result = gfMultiply(result, value);
  return result;
}

function gfMultiply(x, y) {
  let result = 0;
  for (let i = 7; i >= 0; i -= 1) {
    result = (result << 1) ^ ((result >>> 7) * 0x11d);
    result ^= ((y >>> i) & 1) * x;
  }
  return result & 0xff;
}

function maskApplies(mask, x, y) {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return ((x * y) % 2 + (x * y) % 3) === 0;
    case 6: return (((x * y) % 2 + (x * y) % 3) % 2) === 0;
    case 7: return (((x + y) % 2 + (x * y) % 3) % 2) === 0;
    default: return false;
  }
}

function calculatePenalty(modules) {
  let penalty = 0;

  for (let y = 0; y < SIZE; y += 1) penalty += runPenalty(modules[y]);
  for (let x = 0; x < SIZE; x += 1) penalty += runPenalty(modules.map((row) => row[x]));

  for (let y = 0; y < SIZE - 1; y += 1) {
    for (let x = 0; x < SIZE - 1; x += 1) {
      const color = modules[y][x];
      if (modules[y][x + 1] === color && modules[y + 1][x] === color && modules[y + 1][x + 1] === color) {
        penalty += 3;
      }
    }
  }

  const patternA = "10111010000";
  const patternB = "00001011101";
  for (let y = 0; y < SIZE; y += 1) {
    const row = modules[y].map(Number).join("");
    penalty += patternPenalty(row, patternA) + patternPenalty(row, patternB);
  }
  for (let x = 0; x < SIZE; x += 1) {
    const column = modules.map((row) => Number(row[x])).join("");
    penalty += patternPenalty(column, patternA) + patternPenalty(column, patternB);
  }

  const dark = modules.flat().filter(Boolean).length;
  const total = SIZE * SIZE;
  penalty += Math.floor(Math.abs(dark * 20 - total * 10) / total) * 10;
  return penalty;
}

function runPenalty(line) {
  let penalty = 0;
  let runColor = line[0];
  let runLength = 1;
  for (let i = 1; i < line.length; i += 1) {
    if (line[i] === runColor) {
      runLength += 1;
    } else {
      if (runLength >= 5) penalty += runLength - 2;
      runColor = line[i];
      runLength = 1;
    }
  }
  if (runLength >= 5) penalty += runLength - 2;
  return penalty;
}

function patternPenalty(line, pattern) {
  let penalty = 0;
  let index = line.indexOf(pattern);
  while (index !== -1) {
    penalty += 40;
    index = line.indexOf(pattern, index + 1);
  }
  return penalty;
}

function matrixToSvg(modules) {
  const quiet = 4;
  const viewSize = SIZE + quiet * 2;
  const rects = [];
  modules.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) rects.push(`<rect x="${x + quiet}" y="${y + quiet}" width="1" height="1"/>`);
    });
  });

  return `<svg viewBox="0 0 ${viewSize} ${viewSize}" role="img" aria-label="QR code" xmlns="http://www.w3.org/2000/svg">
    <rect width="${viewSize}" height="${viewSize}" fill="#fff"/>
    <g fill="#111">${rects.join("")}</g>
  </svg>`;
}

function setFunctionModule(modules, reserved, x, y, dark) {
  modules[y][x] = Boolean(dark);
  reserve(reserved, x, y);
}

function reserve(reserved, x, y) {
  if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) reserved[y][x] = true;
}

function bitsOf(value, length) {
  return Array.from({ length }, (_, index) => (value >>> (length - 1 - index)) & 1);
}

function getBit(value, index) {
  return ((value >>> index) & 1) !== 0;
}
