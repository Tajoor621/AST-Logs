// AST-Logs logo is integrated here: a correction stays in the ledger printed with the logo.
import { taxiCommissionMinor } from '../../taxi.mjs';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function inferredShare(entry) {
  if (!entry.amount_minor) return 0;
  return Math.round((entry.driver_share_minor || 0) * 10000 / entry.amount_minor) / 100;
}

export function reviseEntry(data, id, patch) {
  const entries = (data.entries || []).map((entry) => ({ ...entry }));
  const entry = entries.find((item) => item.id === id);
  if (!entry || entry.voided_at) throw new Error('That row cannot be corrected.');
  if (entry.type === 'commission') throw new Error('Correct the fare. The driver share follows it.');
  const date = patch.date || entry.business_date;
  if (!DATE.test(String(date || ''))) throw new Error('Enter a valid date.');
  const amount = patch.amount_minor;
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Amount must be more than zero.');
  entry.business_date = date;
  entry.description = String(patch.description ?? entry.description ?? '').trim();
  if (entry.type === 'receipt') {
    entry.amount_minor = amount;
    if (patch.payment_method) entry.payment_method = String(patch.payment_method);
  } else if (entry.type === 'expense') {
    entry.amount_minor = amount;
    if (patch.category) entry.category = String(patch.category);
  } else if (entry.type === 'fare' && entry.taxi_trip) {
    const sharePercent = patch.sharePercent == null ? inferredShare(entry) : Number(patch.sharePercent);
    if (!Number.isFinite(sharePercent) || sharePercent < 0 || sharePercent > 100) throw new Error('Driver share must be 0–100%.');
    const shareMinor = taxiCommissionMinor(amount, sharePercent);
    const trips = patch.tripCount == null ? (entry.trip_count || 1) : Number(patch.tripCount);
    if (!Number.isInteger(trips) || trips < 1) throw new Error('Trip count must be a whole number of at least 1.');
    entry.amount_minor = amount;
    entry.driver_share_minor = shareMinor;
    entry.trip_count = trips;
    for (const commission of entries) {
      if (commission.type === 'commission' && commission.fare_id === entry.id && !commission.voided_at) {
        commission.amount_minor = shareMinor;
        commission.business_date = date;
      }
    }
  } else if (entry.type === 'fare') {
    const oldAmount = entry.amount_minor;
    entry.amount_minor = amount;
    let total = 0;
    for (const commission of entries) {
      if (commission.type !== 'commission' || commission.fare_id !== entry.id || commission.voided_at) continue;
      const bps = oldAmount > 0 ? Math.round(commission.amount_minor * 10000 / oldAmount) : 0;
      commission.amount_minor = Math.round(amount * bps / 10000);
      commission.business_date = date;
      total += commission.amount_minor;
    }
    if (total > amount) throw new Error('Driver share cannot exceed the fare.');
  } else {
    throw new Error('That row cannot be corrected.');
  }
  return { entries };
}
