export const FREE_SHIPPING_THRESHOLD = 3000;
export const SHIPPING_FLAT_RATE = 150;

export function formatPeso(amount) {
  const num = Number(amount || 0);
  return `₱${num.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
