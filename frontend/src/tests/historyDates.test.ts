import assert from 'node:assert/strict';
import { test } from 'node:test';
import { historyDateRange } from '../utils/historyDates';

test('UTC presets cover today, yesterday, Monday week, month and year', () => {
  const now = new Date('2026-12-21T18:00:00Z');
  assert.deepEqual(historyDateRange('today', now), { date_from: '2026-12-21', date_to: '2026-12-21' });
  assert.deepEqual(historyDateRange('yesterday', now), { date_from: '2026-12-20', date_to: '2026-12-20' });
  assert.deepEqual(historyDateRange('week', now), { date_from: '2026-12-21', date_to: '2026-12-21' });
  assert.deepEqual(historyDateRange('month', now), { date_from: '2026-12-01', date_to: '2026-12-21' });
  assert.deepEqual(historyDateRange('year', now), { date_from: '2026-01-01', date_to: '2026-12-21' });
  assert.deepEqual(historyDateRange('all', now), {});
  assert.deepEqual(historyDateRange('custom', now), {});
});

test('week, leap-day, year and timezone boundaries', () => {
  assert.deepEqual(historyDateRange('week', new Date('2027-01-03T12:00:00Z')), { date_from: '2026-12-28', date_to: '2027-01-03' });
  assert.deepEqual(historyDateRange('yesterday', new Date('2024-03-01T00:00:00Z')), { date_from: '2024-02-29', date_to: '2024-02-29' });
  assert.deepEqual(historyDateRange('yesterday', new Date('2027-01-01T00:00:00Z')), { date_from: '2026-12-31', date_to: '2026-12-31' });
  assert.deepEqual(historyDateRange('today', new Date('2026-12-21T23:30:00-08:00')), { date_from: '2026-12-22', date_to: '2026-12-22' });
});
