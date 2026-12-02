export const count = (n: number | null, decimals = 1) =>
  n === null ? '—' : n.toLocaleString('zh-CN', { maximumFractionDigits: decimals });
export const money = (n: number | null, currency: string, decimals = 0) =>
  n === null ? '—' : n.toLocaleString('zh-CN', {
    style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: decimals,
  });
export const ratio = (n: number | null) => n === null ? '不可计算' : n.toFixed(2) + '×';
export const percent = (n: number | null) => n === null ? '不可计算' : count(n * 100, 2) + '%';

export function saveFile(filename: string, mime: string, data: string) {
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
