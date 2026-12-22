export type DatePreset = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'year' | 'custom';

// History timestamps and date filters use UTC. Weeks start on Monday.
export function historyDateRange(preset: DatePreset, now = new Date()): { date_from?: string; date_to?: string } {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(end);
  switch (preset) {
    case 'today': break;
    case 'yesterday': start.setUTCDate(start.getUTCDate() - 1); end.setUTCDate(end.getUTCDate() - 1); break;
    case 'week': start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7); break;
    case 'month': start.setUTCDate(1); break;
    case 'year': start.setUTCMonth(0, 1); break;
    default: return {};
  }
  return { date_from: start.toISOString().slice(0, 10), date_to: end.toISOString().slice(0, 10) };
}
