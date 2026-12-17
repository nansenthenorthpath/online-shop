export function money(kopecks: number) {
  const abs = Math.abs(kopecks);
  const sign = kopecks < 0 ? '-' : '';
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')} UAH`;
}

export function moneyInput(kopecks: number | null) {
  if (kopecks === null) return '';
  return `${Math.floor(kopecks / 100)}.${String(kopecks % 100).padStart(2, '0')}`;
}

export function parseMoney(input: string): number {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!match) throw new Error(`"${input}" is not a valid amount, use a format like 123.45`);
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

export const date = (iso: string) => new Date(iso).toLocaleString();

export const attributes = (value: Record<string, string>) =>
  Object.entries(value).map(([key, v]) => `${key}: ${v}`).join(', ');
