// AST-Logs logo is integrated here: this check guards the figures printed with the logo.
// Automatic checks for the encrypted books. No I/O. Amounts stay in minor units.
import { balanceOn, statement } from './ledger.mjs';

const TYPES = new Set(['fare', 'receipt', 'expense', 'commission']);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function realDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const y = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(y, month - 1, day));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function push(list, level, code, message) {
  list.push({ level, code, message });
}

// Returns { ok, errors, warnings }. ok is false only when errors is non-empty.
export function validateBooks(data, { today } = {}) {
  const errors = [];
  const warnings = [];
  const add = (level, code, message) => push(level === 'error' ? errors : warnings, level, code, message);
  if (!data || typeof data !== 'object') {
    add('error', 'books', 'The books are missing.');
    return { ok: false, errors, warnings };
  }
  const clients = Array.isArray(data.clients) ? data.clients : null;
  const entries = Array.isArray(data.entries) ? data.entries : null;
  if (!clients) add('error', 'clients', 'Client list is missing.');
  if (!entries) add('error', 'entries', 'Ledger is missing.');
  const vehicles = Array.isArray(data.vehicles) ? data.vehicles : [];
  const drivers = Array.isArray(data.drivers) ? data.drivers : [];
  const meta = data.meta || {};
  if (typeof meta.business !== 'string' || !meta.business.trim()) add('error', 'business', 'Business name is missing.');
  if (typeof meta.currency !== 'string' || !/^[A-Z]{3}$/.test(meta.currency)) add('error', 'currency', 'Currency must be a 3-letter code.');
  if (data.seq != null && (!Number.isSafeInteger(data.seq) || data.seq < 0)) add('error', 'seq', 'Statement sequence is not a valid count.');
  if (!clients || !entries) return { ok: false, errors, warnings };

  const clientIds = new Set();
  const names = new Set();
  for (const c of clients) {
    const name = String(c?.name || '').trim() || 'A client';
    if (!c || typeof c.id !== 'string' || !c.id) {
      add('error', 'client-id', `${name} has no id.`);
      continue;
    }
    if (clientIds.has(c.id)) add('error', 'client-dup', `Duplicate client id for ${name}.`);
    clientIds.add(c.id);
    if (!String(c.name || '').trim()) add('error', 'client-name', 'A client has no name.');
    const key = name.toLowerCase();
    if (names.has(key)) add('error', 'client-name', `Two clients are named ${name}.`);
    names.add(key);
    if (!Number.isSafeInteger(c.opening_balance_minor) || c.opening_balance_minor < 0) add('error', 'opening', `${name} has an invalid opening balance.`);
    if (!Number.isSafeInteger(c.default_fare_minor) || c.default_fare_minor < 0) add('error', 'fare', `${name} has an invalid default fare.`);
  }

  const seen = new Set();
  const byId = new Map();
  for (const e of entries) {
    if (!e || typeof e.id !== 'string' || !e.id) {
      add('error', 'entry-id', 'A ledger row has no id.');
      continue;
    }
    if (seen.has(e.id)) add('error', 'entry-dup', `Duplicate ledger id ${e.id}.`);
    seen.add(e.id);
    byId.set(e.id, e);
    if (!TYPES.has(e.type)) add('error', 'type', `Ledger row ${e.id} has an unknown type.`);
    if (!Number.isSafeInteger(e.amount_minor) || e.amount_minor < 0) add('error', 'amount', `Ledger row ${e.id} has an invalid amount.`);
    if (!DATE.test(String(e.business_date || ''))) add('error', 'date', `Ledger row ${e.id} has an invalid date.`);
    else if (!realDate(e.business_date)) add('warning', 'date-real', `Ledger row ${e.id} is not a real calendar date.`);
    else if (today && e.business_date > today && !e.voided_at) add('warning', 'future', `Ledger row ${e.id} is dated after today.`);
    if (e.voided_at != null && typeof e.voided_at !== 'string') add('error', 'void', `Ledger row ${e.id} has an invalid void mark.`);
  }

  const commissionSum = new Map();
  for (const e of entries) {
    if (!e?.id) continue;
    const needsClient = e.type === 'receipt' || (e.type === 'fare' && !e.taxi_trip);
    if (needsClient && !clientIds.has(e.client_id)) add('error', 'client-ref', `Row ${e.id} is not linked to a known client.`);
    if (e.type === 'fare' && e.taxi_trip) {
      if (!vehicles.some((v) => v && v.id === e.vehicle_id)) add('error', 'vehicle-ref', `Taxi fare ${e.id} points at a missing vehicle.`);
      if (!drivers.some((d) => d && d.id === e.driver_id)) add('error', 'driver-ref', `Taxi fare ${e.id} points at a missing driver.`);
      if (!Number.isSafeInteger(e.driver_share_minor) || e.driver_share_minor < 0 || e.driver_share_minor > e.amount_minor) {
        add('error', 'share', `Taxi fare ${e.id} has a driver share outside the fare.`);
      }
    }
    if (e.type === 'commission') {
      const fare = byId.get(e.fare_id);
      if (!fare || fare.type !== 'fare') add('error', 'commission-ref', `Commission ${e.id} is not tied to a fare.`);
      else if (Number.isSafeInteger(e.amount_minor) && Number.isSafeInteger(fare.amount_minor)) {
        if (e.amount_minor > fare.amount_minor) add('error', 'commission-amt', `Commission ${e.id} is larger than its fare.`);
        if (fare.voided_at && !e.voided_at) add('error', 'commission-void', `Fare ${fare.id} is voided but its commission is still active.`);
        if (!fare.voided_at && e.voided_at) add('warning', 'commission-void', `Commission ${e.id} is voided while its fare is still active.`);
        if (fare.taxi_trip && !fare.voided_at && !e.voided_at && Number.isSafeInteger(fare.driver_share_minor) && e.amount_minor !== fare.driver_share_minor) {
          add('error', 'share-match', `Taxi commission ${e.id} does not match the driver share on the fare.`);
        }
      }
      if (!e.voided_at && Number.isSafeInteger(e.amount_minor)) commissionSum.set(e.fare_id, (commissionSum.get(e.fare_id) || 0) + e.amount_minor);
    }
  }
  for (const [fareId, total] of commissionSum) {
    const fare = byId.get(fareId);
    if (fare && fare.type === 'fare' && !fare.voided_at && Number.isSafeInteger(fare.amount_minor) && total > fare.amount_minor) {
      add('error', 'commission-sum', `Commissions on fare ${fareId} add up to more than the fare.`);
    }
  }

  for (const c of clients) {
    if (!c?.id || !Number.isSafeInteger(c.opening_balance_minor) || c.opening_balance_minor < 0) continue;
    const owed = balanceOn(c, entries, '9999-12-31');
    const report = statement(c, entries, { from: '0001-01-01', to: '9999-12-31', number: 'check' });
    if (report.closing_minor !== owed || report.closing_minor !== report.opening_minor + report.fares_minor - report.paid_minor) {
      add('error', 'reconcile', `${c.name || 'A client'}: the statement does not match the client balance.`);
    } else if (owed < 0) {
      add('warning', 'credit', `${c.name || 'A client'} has a credit balance. Payments exceed what is owed.`);
    }
  }

  const assigned = new Map();
  for (const v of vehicles) {
    if (!v?.active || !v.driver_id) continue;
    const plate = v.plate || v.id;
    if (assigned.has(v.driver_id)) add('warning', 'assign', `One driver is assigned to both ${assigned.get(v.driver_id)} and ${plate}.`);
    else assigned.set(v.driver_id, plate);
  }

  const plates = new Set();
  for (const v of vehicles) {
    const plate = String(v?.plate || '').trim().toLowerCase();
    if (!plate) continue;
    if (plates.has(plate)) add('warning', 'plate', `Two vehicles use the plate ${v.plate}.`);
    plates.add(plate);
  }

  return { ok: errors.length === 0, errors, warnings };
}
