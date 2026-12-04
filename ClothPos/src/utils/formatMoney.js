export const CURRENCY_CODE = 'ERN';

export default function formatMoney(value) {
  const amount = Number(value);
  const n = Number.isFinite(amount) ? amount : 0;
  return `ERN ${n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
