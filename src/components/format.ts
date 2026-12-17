/**
 * Formattazione dei numeri mostrati nell'interfaccia, come nella versione italiana di Photoshop:
 * virgola decimale; lo zoom sotto il 100% ha tre cifre significative (66,7%, 12,5%, 6,25%).
 */

export function formatNumber(v: number, decimals = 1): string {
  return String(Number(v.toFixed(decimals))).replace('.', ',');
}

export function formatZoom(zoom: number): string {
  const pct = zoom * 100;
  const text = pct >= 100 ? String(Math.round(pct)) : String(Number(pct.toPrecision(3)));
  return `${text.replace('.', ',')}%`;
}
