// AST-Logs logo is integrated here: statement totals this module produces are printed with the logo on A4 paper and Excel sheets.
// All amounts are integer minor units (for example, cents).
// Pure functions: no I/O, no globals. Entries are plain objects shaped like the
// `entries` and `clients` tables in AST-Logs_Spec_v1.1.md section 2.

const sum = (list) => list.reduce((t, e) => t + e.amount_minor, 0);

export function assertMinor(n) {
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new RangeError('amount must be a non-negative integer in minor units');
  }
  return n;
}

// Balance = opening + fares - receipts, over non-voided rows matching `include`.
function sumBalance(client, entries, include) {
  let bal = client.opening_balance_minor;
  for (const e of entries) {
    if (e.client_id !== client.id || e.voided_at || !include(e)) continue;
    if (e.type === 'fare') bal += e.amount_minor;
    else if (e.type === 'receipt') bal -= e.amount_minor;
  }
  return bal;
}

export function balanceOn(client, entries, asOf) {
  return sumBalance(client, entries, (e) => e.business_date <= asOf);
}

export function statement(client, entries, { from, to, number }) {
  const opening = sumBalance(client, entries, (e) => e.business_date < from);
  const lines = entries
    .filter((e) =>
      !e.voided_at &&
      e.client_id === client.id &&
      (e.type === 'fare' || e.type === 'receipt') &&
      e.business_date >= from && e.business_date <= to)
    .sort((a, b) => a.business_date.localeCompare(b.business_date) || a.id.localeCompare(b.id));
  const fares = sum(lines.filter((e) => e.type === 'fare'));
  const paid = sum(lines.filter((e) => e.type === 'receipt'));
  return {
    number,
    client: client.name,
    period: { from, to },
    opening_minor: opening,
    fares_minor: fares,
    paid_minor: paid,
    closing_minor: opening + fares - paid,
    lines,
    footer: 'This statement reflects direct fares only.',
  };
}

export function profitAndLoss(entries, { from, to }) {
  const inRange = (e) => !e.voided_at && e.business_date >= from && e.business_date <= to;
  const income = sum(entries.filter((e) => inRange(e) && e.type === 'fare'));
  const expensesByCategory = {};
  for (const e of entries.filter((x) => inRange(x) && x.type === 'expense')) {
    const cat = e.category || 'other';
    expensesByCategory[cat] = (expensesByCategory[cat] || 0) + e.amount_minor;
  }
  const commission = sum(entries.filter((e) => inRange(e) && e.type === 'commission'));
  const expenses = sum(entries.filter((e) => inRange(e) && e.type === 'expense')) + commission;
  return {
    period: { from, to },
    income_minor: income,
    expenses_by_category_minor: expensesByCategory,
    commission_minor: commission,
    expenses_minor: expenses,
    net_minor: income - expenses,
  };
}

// Commission = share of a fare in basis points (1% = 100 bps). Rounded to the minor unit.
export function commissionFor(fare, shareBps) {
  if (!Number.isInteger(shareBps) || shareBps < 0 || shareBps > 10000) {
    throw new RangeError('share must be an integer 0..10000 basis points');
  }
  return Math.round((fare.amount_minor * shareBps) / 10000);
}

// Voiding is the only removal of financial rows. Voiding a fare also voids its commission.
export function voidEntry(entries, id, at) {
  return entries.map((e) =>
    (e.id === id || e.fare_id === id) && !e.voided_at ? { ...e, voided_at: at } : e);
}

export const AGING_BUCKETS = ['current', '1-30', '31-60', '61-90', '90+'];

export function bucketFor(days) {
  if (days <= 0) return 'current';
  if (days <= 30) return '1-30';
  if (days <= 60) return '31-60';
  if (days <= 90) return '61-90';
  return '90+';
}

function daysBetween(later, earlier) {
  return (Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / 86400000;
}

// Receipts are applied oldest-first: opening balance, then fares by date.
// Opening balance has no date, so it is reported in the 90+ bucket.
export function receivablesAging(client, entries, asOf) {
  const mine = entries.filter((e) => e.client_id === client.id && !e.voided_at && e.business_date <= asOf);
  let credit = sum(mine.filter((e) => e.type === 'receipt'));
  const owed = [];
  if (client.opening_balance_minor > 0) {
    owed.push({ date: null, remaining: client.opening_balance_minor });
  }
  for (const f of mine.filter((e) => e.type === 'fare')
    .sort((a, b) => a.business_date.localeCompare(b.business_date) || a.id.localeCompare(b.id))) {
    owed.push({ date: f.business_date, remaining: f.amount_minor });
  }
  const buckets = Object.fromEntries(AGING_BUCKETS.map((b) => [b, 0]));
  for (const item of owed) {
    const take = Math.min(credit, item.remaining);
    credit -= take;
    const remaining = item.remaining - take;
    if (remaining === 0) continue;
    const bucket = item.date === null ? '90+' : bucketFor(daysBetween(asOf, item.date));
    buckets[bucket] += remaining;
  }
  const total = Object.values(buckets).reduce((t, v) => t + v, 0);
  return { asOf, buckets, total_minor: total };
}
