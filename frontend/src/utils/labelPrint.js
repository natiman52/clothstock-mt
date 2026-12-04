const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

const CODE39 = {
  0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw',
  5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn',
  A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn',
  F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn',
  K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn',
  P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn',
  U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn',
  $: 'nwnwnwnnn', '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn',
};

export function isEan13(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length !== 13) return false;
  const body = digits.slice(0, 12);
  const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return String((10 - (sum % 10)) % 10) === digits[12];
}

function encodeEan13(digits) {
  const parity = PARITY[Number(digits[0])];
  let bits = '101';
  for (let i = 1; i <= 6; i += 1) {
    bits += (parity[i - 1] === 'G' ? G : L)[Number(digits[i])];
  }
  bits += '01010';
  for (let i = 7; i <= 12; i += 1) {
    bits += R[Number(digits[i])];
  }
  return `${bits}101`;
}

function bitsFromCode39(value) {
  const payload = `*${String(value || '').toUpperCase().replace(/[^0-9A-Z. $/+% -]/g, '-')}*`;
  let bits = '';
  for (const char of payload) {
    const pattern = CODE39[char] || CODE39['-'];
    let bar = true;
    for (const mark of pattern) {
      const unit = mark === 'w' ? 3 : 1;
      bits += (bar ? '1' : '0').repeat(unit);
      bar = !bar;
    }
    bits += '0';
  }
  return bits;
}

function barcodeBits(value) {
  const digits = String(value || '').replace(/\s+/g, '');
  if (isEan13(digits)) return encodeEan13(digits.replace(/\D/g, ''));
  return bitsFromCode39(digits);
}

export function normalizeLabel(row) {
  return {
    id: row.id,
    productName: row.product_name || row.productName || '',
    sku: row.sku || '',
    barcode: String(row.barcode || '').trim(),
    size: row.size || '',
    color: row.color || '',
    price: formatPrice(row.price),
  };
}

function formatPrice(value) {
  if (value === null || value === undefined || value === '') return '';
  const numeric = Number(value);
  if (Number.isFinite(numeric)) return `ERN ${numeric.toFixed(2)}`;
  return String(value);
}

function zplText(value, max = 42) {
  return String(value || '').replace(/[\^~\\]/g, ' ').slice(0, max);
}

export function buildZpl(labels) {
  return labels.map((label) => {
    const name = zplText(label.productName, 32);
    const sku = zplText(label.sku, 28);
    const meta = zplText(`${label.size} / ${label.color}`, 28);
    const price = zplText(label.price, 16);
    const code = zplText(label.barcode, 32);
    const digits = code.replace(/\D/g, '');
    const fd = digits || code;
    return [
      '^XA',
      '^CI28',
      '^PW448',
      '^LL360',
      '^LH0,0',
      `^FO20,16^A0N,28,28^FD${name}^FS`,
      `^FO20,48^A0N,22,22^FD${sku}^FS`,
      `^FO20,74^A0N,20,20^FD${meta}^FS`,
      `^FO300,16^A0N,28,28^FD${price}^FS`,
      '^BY3,3,100',
      '^FO20,110',
      '^BCN,100,Y,N,N',
      `^FD${fd}^FS`,
      '^XZ',
    ].join('\n');
  }).join('\n');
}

function pdfEscape(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, '?');
}

function buildPageStream(pageLabels) {
  const pageW = 595.28;
  const pageH = 841.89;
  const cols = 2;
  const rows = 5;
  const marginX = 28;
  const marginY = 28;
  const gapX = 12;
  const gapY = 12;
  const labelW = (pageW - marginX * 2 - gapX) / cols;
  const labelH = (pageH - marginY * 2 - gapY * (rows - 1)) / rows;
  const chunks = [];
  pageLabels.forEach((label, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = marginX + col * (labelW + gapX);
    const yTop = pageH - marginY - row * (labelH + gapY);
    const y = yTop - labelH;
    chunks.push(`${x.toFixed(2)} ${y.toFixed(2)} ${labelW.toFixed(2)} ${labelH.toFixed(2)} re S`);
    chunks.push('BT');
    chunks.push(`/F1 9 Tf`);
    chunks.push(`${(x + 8).toFixed(2)} ${(y + labelH - 16).toFixed(2)} Td (${pdfEscape(label.productName)}) Tj`);
    chunks.push(`/F1 8 Tf`);
    chunks.push(`0 -12 Td (${pdfEscape(label.sku)}) Tj`);
    chunks.push(`0 -11 Td (${pdfEscape(`${label.size} / ${label.color}`)}) Tj`);
    chunks.push(`ET`);
    chunks.push('BT');
    chunks.push(`/F1 10 Tf`);
    chunks.push(`${(x + labelW - 70).toFixed(2)} ${(y + labelH - 16).toFixed(2)} Td (${pdfEscape(label.price)}) Tj`);
    chunks.push('ET');
    const bits = barcodeBits(label.barcode);
    const barH = 36;
    const barY = y + 22;
    const barX = x + 10;
    const maxW = labelW - 20;
    const module = Math.max(0.6, Math.min(1.2, maxW / bits.length));
    const originX = barX + (maxW - bits.length * module) / 2;
    for (let i = 0; i < bits.length; i += 1) {
      if (bits[i] !== '1') continue;
      chunks.push('0 g');
      chunks.push(`${(originX + i * module).toFixed(2)} ${barY.toFixed(2)} ${module.toFixed(2)} ${barH.toFixed(2)} re f`);
    }
    chunks.push('BT');
    chunks.push(`/F1 8 Tf`);
    chunks.push(`${(x + 8).toFixed(2)} ${(y + 8).toFixed(2)} Td (${pdfEscape(label.barcode)}) Tj`);
    chunks.push('ET');
  });
  return chunks.join('\n');
}

export function buildLabelPdfBlob(labels) {
  const perPage = 10;
  const pages = [];
  const source = labels.length ? labels : [];
  for (let i = 0; i < source.length; i += perPage) {
    pages.push(source.slice(i, i + perPage));
  }
  if (!pages.length) pages.push([]);

  const encoder = new TextEncoder();
  const pieces = ['%PDF-1.4\n'];
  const offsets = [0];

  function addObject(body) {
    offsets.push(pieces.reduce((sum, part) => sum + encoder.encode(part).length, 0));
    pieces.push(`${offsets.length - 1} 0 obj\n${body}\nendobj\n`);
    return offsets.length - 1;
  }

  const fontId = 3 + pages.length * 2;
  const kids = pages.map((_, index) => `${3 + index * 2} 0 R`).join(' ');
  addObject('<< /Type /Catalog /Pages 2 0 R >>');
  addObject(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  pages.forEach((pageLabels) => {
    const stream = buildPageStream(pageLabels);
    const pageIdPlaceholder = offsets.length; // next id
    const contentId = pageIdPlaceholder + 1;
    addObject(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`,
    );
    addObject(`<< /Length ${encoder.encode(stream).length} >>\nstream\n${stream}\nendstream`);
  });
  addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

  const xrefStart = pieces.reduce((sum, part) => sum + encoder.encode(part).length, 0);
  let xref = `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pieces.push(xref);
  pieces.push(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);
  return new Blob(pieces, { type: 'application/pdf' });
}

export function downloadText(filename, text) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  downloadBlob(filename, blob);
}

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function openPdfBlob(blob) {
  const url = URL.createObjectURL(blob);
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (!opened) {
    downloadBlob('barcode-labels.pdf', blob);
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

