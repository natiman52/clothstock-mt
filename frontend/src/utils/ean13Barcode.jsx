const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

export function isEan13(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length !== 13) return false;
  const body = digits.slice(0, 12);
  const checksum = ean13Check(body);
  return checksum === digits[12];
}

function ean13Check(body) {
  const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return String((10 - (sum % 10)) % 10);
}

function encode(digits) {
  const first = Number(digits[0]);
  const parity = PARITY[first];
  let bits = '101';
  for (let i = 1; i <= 6; i += 1) {
    const set = parity[i - 1] === 'G' ? G : L;
    bits += set[Number(digits[i])];
  }
  bits += '01010';
  for (let i = 7; i <= 12; i += 1) {
    bits += R[Number(digits[i])];
  }
  bits += '101';
  return bits;
}

export function BarcodeMark({ value, height = 48 }) {
  const digits = String(value || '').replace(/\s+/g, '');
  const ean = digits.replace(/\D/g, '');
  const pattern = ean.length === 13 ? encode(ean) : null;
  const bars = pattern
    ? [...pattern].map((bit, index) => (bit === '1' ? (
      <rect key={index} x={index} y="0" width="1" height={height} fill="currentColor" />
    ) : null))
    : null;

  return (
    <div className="flex flex-col items-center text-on-surface">
      {pattern ? (
        <svg
          className="barcode-svg"
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${pattern.length} ${height}`}
          preserveAspectRatio="none"
          width="140"
          height={height}
          aria-hidden="true"
        >
          {bars}
        </svg>
      ) : (
        <div className="h-12 w-36 border border-dashed border-outline-variant/60" />
      )}
      <span className="font-mono text-[11px] tracking-[0.18em] mt-1">{digits}</span>
    </div>
  );
}
