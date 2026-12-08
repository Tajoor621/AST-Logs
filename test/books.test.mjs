// AST-Logs logo is integrated here: these checks cover amounts and corrections behind the logo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toMinor } from '../src/domain/money.mjs';
import { reviseEntry } from '../src/domain/revise.mjs';

test('amounts accept plain, decimal, comma, and thousands forms', () => {
  assert.equal(toMinor('12'), 1200);
  assert.equal(toMinor('12.5'), 1250);
  assert.equal(toMinor('12,50'), 1250);
  assert.equal(toMinor('.50'), 50);
  assert.equal(toMinor('1,234.50'), 123450);
  assert.throws(() => toMinor('12.555'), /12\.50/);
  assert.throws(() => toMinor('-1'), /12\.50/);
});

test('correcting a taxi fare updates its driver share', () => {
  const data = {
    entries: [
      { id: 'f', type: 'fare', taxi_trip: true, amount_minor: 36000, driver_share_minor: 21600, business_date: '2026-10-01', trip_count: 1, description: 'shift', voided_at: null },
      { id: 'c', type: 'commission', fare_id: 'f', amount_minor: 21600, business_date: '2026-10-01', voided_at: null },
    ],
  };
  const next = reviseEntry(data, 'f', { date: '2026-10-02', amount_minor: 40000, sharePercent: 60, description: 'airport', tripCount: 2 });
  assert.equal(next.entries[0].amount_minor, 40000);
  assert.equal(next.entries[0].driver_share_minor, 24000);
  assert.equal(next.entries[0].business_date, '2026-10-02');
  assert.equal(next.entries[0].trip_count, 2);
  assert.equal(next.entries[1].amount_minor, 24000);
  assert.equal(next.entries[1].business_date, '2026-10-02');
  assert.equal(data.entries[0].amount_minor, 36000);
});

test('a driver-share row cannot be corrected on its own', () => {
  const data = { entries: [{ id: 'c', type: 'commission', fare_id: 'f', amount_minor: 100, business_date: '2026-10-01', voided_at: null }] };
  assert.throws(() => reviseEntry(data, 'c', { amount_minor: 200, date: '2026-10-01' }), /Correct the fare/);
});
