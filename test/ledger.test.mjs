// AST-Logs logo is integrated here: statement figures from this suite are what A4 paper and Excel sheets print under the logo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertMinor, balanceOn, statement, profitAndLoss,
  commissionFor, voidEntry, receivablesAging,
} from '../src/domain/ledger.mjs';

const client = { id: 'c1', name: 'Acme Hotel', opening_balance_minor: 1000 };
const entries = [
  { id: 'f1', type: 'fare', client_id: 'c1', business_date: '2026-01-05', amount_minor: 500 },
  { id: 'f2', type: 'fare', client_id: 'c1', business_date: '2026-01-20', amount_minor: 800 },
  { id: 'r1', type: 'receipt', client_id: 'c1', business_date: '2026-01-25', amount_minor: 300 },
  { id: 'x1', type: 'expense', category: 'fuel', business_date: '2026-01-10', amount_minor: 200 },
  { id: 'k1', type: 'commission', fare_id: 'f2', business_date: '2026-01-20', amount_minor: 240 },
];

test('rejects non-integer or negative money', () => {
  assert.throws(() => assertMinor(10.5), RangeError);
  assert.throws(() => assertMinor(-1), RangeError);
  assert.equal(assertMinor(0), 0);
});

test('balance = opening + fares - receipts', () => {
  assert.equal(balanceOn(client, entries, '2026-12-31'), 1000 + 500 + 800 - 300);
});

test('voided rows are excluded from balances', () => {
  const after = voidEntry(entries, 'f2', '2026-02-01');
  assert.equal(balanceOn(client, after, '2026-12-31'), 1000 + 500 - 300);
});

test('voiding a fare also voids its commission', () => {
  const after = voidEntry(entries, 'f2', '2026-02-01');
  assert.ok(after.find((e) => e.id === 'k1').voided_at);
});

test('statement contains only fares and receipts, and reconciles', () => {
  const s = statement(client, entries, { from: '2026-01-01', to: '2026-01-31', number: 'AST-2026-000001' });
  assert.ok(s.lines.every((l) => l.type === 'fare' || l.type === 'receipt'));
  assert.equal(s.opening_minor, 1000);
  assert.equal(s.fares_minor, 1300);
  assert.equal(s.paid_minor, 300);
  assert.equal(s.closing_minor, 2000);
  assert.equal(s.footer, 'This statement reflects direct fares only.');
});

test('statement opening balance respects period start', () => {
  const s = statement(client, entries, { from: '2026-01-15', to: '2026-01-31', number: 'x' });
  assert.equal(s.opening_minor, 1000 + 500);
  assert.equal(s.fares_minor, 800);
});

test('commission is basis-point share, rounded to minor unit', () => {
  assert.equal(commissionFor({ amount_minor: 800 }, 3000), 240);
  assert.equal(commissionFor({ amount_minor: 333 }, 5000), 167);
  assert.throws(() => commissionFor({ amount_minor: 1 }, 10001), RangeError);
});

test('P&L nets expenses and commissions against fares', () => {
  const p = profitAndLoss(entries, { from: '2026-01-01', to: '2026-01-31' });
  assert.equal(p.income_minor, 1300);
  assert.equal(p.expenses_by_category_minor.fuel, 200);
  assert.equal(p.commission_minor, 240);
  assert.equal(p.net_minor, 1300 - 200 - 240);
});

test('aging applies receipts oldest-first and buckets by age', () => {
  const a = receivablesAging(client, entries, '2026-03-01');
  // Receipt 300 covers opening 1000 first, leaving opening 700 in 90+.
  // Fares 500 (Jan 5, 55 days) and 800 (Jan 20, 40 days) remain whole, both 31-60.
  assert.equal(a.buckets['90+'], 700);
  assert.equal(a.buckets['31-60'], 500 + 800);
  assert.equal(a.total_minor, 2000);
});

test('aging buckets fares by days outstanding', () => {
  const noOpening = { ...client, opening_balance_minor: 0 };
  const a = receivablesAging(noOpening, entries, '2026-02-10');
  // Fare 500 on Jan 5 is 36 days old -> 31-60. Fare 800 on Jan 20 is 21 days -> 1-30.
  // Receipt 300 applied to the Jan 5 fare first.
  assert.equal(a.buckets['31-60'], 200);
  assert.equal(a.buckets['1-30'], 800);
  assert.equal(a.total_minor, 1000);
});
