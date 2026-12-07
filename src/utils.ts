export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const k = 1024;
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  const val = bytes / Math.pow(k, i);
  const formatted = val >= 100 ? val.toFixed(0) : val.toFixed(1).replace('.', ',');
  return `${formatted} ${units[i]}`;
}

export function formatNumber(n: number): string {
  return n.toLocaleString('es-ES');
}

export function formatRelativeDate(modifiedSecs: number): string {
  if (!modifiedSecs) return '—';
  const nowSecs = Math.floor(Date.now() / 1000);
  const diff = Math.max(0, nowSecs - modifiedSecs);
  const days = Math.floor(diff / 86400);
  if (days === 0) return 'hoy';
  if (days === 1) return 'ayer';
  if (days < 30) return `hace ${days} días`;
  const months = Math.floor(days / 30);
  if (months === 1) return 'hace 1 mes';
  if (months < 12) return `hace ${months} meses`;
  const years = Math.floor(months / 12);
  return years === 1 ? 'hace 1 año' : `hace ${years} años`;
}

export const CATEGORY_COLORS: Record<string, string> = {
  video_audio: '#a855f7',
  dev: '#22c55e',
  images: '#ec4899',
  apps: '#3b82f6',
  downloads: '#14b8a6',
  app_data: '#6366f1',
  documents: '#eab308',
  ai_models: '#f97316',
  other: '#71717a',
};
