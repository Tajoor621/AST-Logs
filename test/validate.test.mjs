// AST-Logs logo is integrated here: these checks guard the figures printed with the logo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateBooks } from '../src/domain/validate.mjs';

const books = () => ({
  seq: 1,
  meta: { business: 'Noor Fleet', currency: 'AED' },
  vehicles: [{ id: 'v1', plate: 'A 1', active: true, driver_id: 'd1' }],
  drivers: [{ id: 'd1', name: 'Ali', active: true }],
  clients: [{ id: 'c1', name: 'Springs 15', opening_balance_minor: 10000, default_fare_minor: 12000, is_active: true }],
  entries: [
    { id: 'f1', type: 'fare', client_id: 'c1', business_date: '2026-10-26', amount_minor: 12000, description: 'Home - Office - Home', voided_at: null },
    { id: 'r1', type: 'receipt', client_id: 'c1', business_date: '2026-10-28', amount_minor: 6000, payment_method: 'cash', voided_at: null },
    { id: 't1', type: 'fare', taxi_trip: true, vehicle_id: 'v1', driver_id: 'd1', business_date: '2026-10-26', amount_minor: 30000, driver_share_minor: 15000, voided_at: null },
    { id: 'k1', type: 'commission', fare_id: 't1', business_date: '2026-10-26', amount_minor: 15000, voided_at: null },
  ],
});

test('a consistent book passes the automatic data check', () => {
  const report = validateBooks(books(), { today: '2026-10-30' });
  assert.equal(report.ok, true);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.warnings, []);
});

test('invalid money, a broken client link, and a commission mismatch are errors', () => {
  const data = books();
  data.entries.push({ id: 'bad', type: 'fare', client_id: 'missing', business_date: '2026-10-01', amount_minor: 10.5, voided_at: null });
  data.entries.push({ id: 'k2', type: 'commission', fare_id: 'f1', business_date: '2026-10-26', amount_minor: 99999, voided_at: null });
  const report = validateBooks(data, { today: '2026-10-30' });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((e) => e.code === 'amount'));
  assert.ok(report.errors.some((e) => e.code === 'client-ref'));
  assert.ok(report.errors.some((e) => e.code === 'commission-amt'));
});

test('a voided fare with a live commission is rejected', () => {
  const data = books();
  data.entries[0].voided_at = '2026-10-29T00:00:00.000Z';
  data.entries.push({ id: 'k3', type: 'commission', fare_id: 'f1', business_date: '2026-10-26', amount_minor: 1000, voided_at: null });
  const report = validateBooks(data);
  assert.ok(report.errors.some((e) => e.code === 'commission-void'));
});

test('taxi commission must equal the driver share stored on the fare', () => {
  const data = books();
  data.entries.find((e) => e.id === 'k1').amount_minor = 1000;
  const report = validateBooks(data);
  assert.ok(report.errors.some((e) => e.code === 'share-match'));
});

test('a credit balance is a warning and does not fail the check', () => {
  const data = books();
  data.entries.find((e) => e.id === 'r1').amount_minor = 50000;
  const report = validateBooks(data, { today: '2026-10-30' });
  assert.equal(report.ok, true);
  assert.ok(report.warnings.some((e) => e.code === 'credit'));
});

test('a future date is a warning', () => {
  const data = books();
  data.entries[0].business_date = '2026-12-31';
  const report = validateBooks(data, { today: '2026-10-30' });
  assert.equal(report.ok, true);
  assert.ok(report.warnings.some((e) => e.code === 'future'));
});

test('commissions that together exceed the fare are rejected', () => {
  const data = books();
  data.entries.push({ id: 'k4', type: 'commission', fare_id: 'f1', business_date: '2026-10-26', amount_minor: 7000, voided_at: null });
  data.entries.push({ id: 'k5', type: 'commission', fare_id: 'f1', business_date: '2026-10-26', amount_minor: 6000, voided_at: null });
  const report = validateBooks(data, { today: '2026-10-30' });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((e) => e.code === 'commission-sum'));
});

test('an impossible calendar date is a warning', () => {
  const data = books();
  data.entries[0].business_date = '2026-02-31';
  const report = validateBooks(data, { today: '2026-10-30' });
  assert.equal(report.ok, true);
  assert.ok(report.warnings.some((e) => e.code === 'date-real'));
});
