// AST-Logs logo is integrated here: the signed audit chain guards the figures printed with the logo.
// Private hash chain. Nothing here is sent to a public network.
import { sha256Hex } from './sha256.mjs';
import { signPayload, verifyPayload } from '../security/sign.mjs';

function canonicalize(value) {
  if (value === null) return 'null';
  const kind = typeof value;
  if (kind === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  if (kind === 'string' || kind === 'boolean') return JSON.stringify(value);
  if (kind !== 'object') return 'null';
  if (Array.isArray(value)) return `[${value.map((item) => canonicalize(item === undefined ? null : item)).join(',')}]`;
  const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`;
}

export function publicBooks(data) {
  const signing = data?.signing?.publicJwk
    ? { fingerprint: data.signing.fingerprint || '', publicJwk: data.signing.publicJwk }
    : null;
  return {
    meta: data?.meta || null,
    seq: data?.seq || 0,
    lockMinutes: data?.lockMinutes || 0,
    clients: data?.clients || [],
    entries: data?.entries || [],
    vehicles: data?.vehicles || [],
    drivers: data?.drivers || [],
    signing,
  };
}

export function booksDigest(data) {
  return sha256Hex(canonicalize(publicBooks(data)));
}

function linkBody(record) {
  return { n: record.n, at: record.at, action: record.action, note: record.note, books: record.books, prev: record.prev };
}

export function linkHash(record) {
  return sha256Hex(canonicalize(linkBody(record)));
}

const issue = (level, code, message) => ({ level, code, message });

export async function appendAudit(data, { at, action, note }) {
  if (!data?.signing?.privateJwk) throw new Error('The audit chain has no signing key.');
  const list = Array.isArray(data.audit) ? data.audit : [];
  const body = {
    n: list.length + 1,
    at,
    action: action || 'save',
    note: note || 'Books saved',
    books: booksDigest(data),
    prev: list.length ? list[list.length - 1].hash : '',
  };
  const hash = linkHash(body);
  const sig = await signPayload(data.signing.privateJwk, { v: 1, kind: 'audit', hash });
  return [...list, { ...body, hash, sig }];
}

export async function verifyAudit(data, { allowTipDrift = false } = {}) {
  const errors = [];
  const warnings = [];
  const list = Array.isArray(data?.audit) ? data.audit : [];
  if (!list.length) {
    warnings.push(issue('warning', 'chain-new', 'The audit chain has not started. It begins with the next save.'));
    return { ok: true, errors, warnings };
  }
  if (!data?.signing?.publicJwk) {
    errors.push(issue('error', 'chain', 'The audit chain has no public key.'));
    return { ok: false, errors, warnings };
  }
  let prev = '';
  for (let i = 0; i < list.length; i++) {
    const rec = list[i];
    const linked = rec && rec.n === i + 1 && rec.prev === prev && rec.hash === linkHash(rec);
    if (!linked) {
      errors.push(issue('error', 'chain', `Audit block ${rec?.n ?? i + 1} does not match the previous block.`));
      break;
    }
    const signed = await verifyPayload(data.signing.publicJwk, { v: 1, kind: 'audit', hash: rec.hash }, rec.sig);
    if (!signed) {
      errors.push(issue('error', 'chain-sig', `Audit block ${rec.n} was not signed by this vault.`));
      break;
    }
    prev = rec.hash;
  }
  if (!errors.length && !allowTipDrift && list[list.length - 1].books !== booksDigest(data)) {
    errors.push(issue('error', 'chain-tip', 'The books were changed after the latest audit block.'));
  }
  return { ok: errors.length === 0, errors, warnings };
}

export function auditExport(data) {
  return {
    v: 1,
    kind: 'ast-logs-audit',
    business: data?.meta?.business || '',
    fingerprint: data?.signing?.fingerprint || '',
    publicJwk: data?.signing?.publicJwk || null,
    records: Array.isArray(data?.audit) ? data.audit : [],
  };
}

function money(minor, currency) {
  const n = Number(minor);
  if (!Number.isFinite(n)) return '';
  return `${(n / 100).toFixed(2)}${currency ? ` ${currency}` : ''}`;
}

function who(list, id) {
  return (list || []).find((item) => item.id === id)?.name || '';
}

function entryNote(entry, data) {
  const amount = money(entry.amount_minor, data.meta?.currency);
  if (entry.taxi_trip && entry.type === 'fare') return `Taxi revenue ${amount}`;
  if (entry.type === 'fare') return `Fare ${amount}${who(data.clients, entry.client_id) ? ` for ${who(data.clients, entry.client_id)}` : ''}`;
  if (entry.type === 'receipt') return `Payment ${amount}${who(data.clients, entry.client_id) ? ` from ${who(data.clients, entry.client_id)}` : ''}`;
  if (entry.type === 'expense') return `Expense ${amount}${entry.category ? ` (${entry.category})` : ''}`;
  if (entry.type === 'commission') return `Driver share ${amount}`;
  return `${entry.type || 'Entry'} ${amount}`.trim();
}

export function describeChange(before, after) {
  if (!before) return { action: 'create', note: 'Vault created' };
  const notes = [];
  const oldEntries = new Map((before.entries || []).map((entry) => [entry.id, entry]));
  const addedFares = new Set((after.entries || []).filter((entry) => !oldEntries.has(entry.id) && entry.type === 'fare').map((entry) => entry.id));
  const changedFares = new Set();
  for (const entry of after.entries || []) {
    const old = oldEntries.get(entry.id);
    if (old && entry.type === 'fare' && !old.voided_at && !entry.voided_at && (old.amount_minor !== entry.amount_minor || old.business_date !== entry.business_date || String(old.description || '') !== String(entry.description || ''))) {
      changedFares.add(entry.id);
    }
  }
  for (const entry of after.entries || []) {
    const old = oldEntries.get(entry.id);
    if (!old) {
      if (entry.type === 'commission' && addedFares.has(entry.fare_id)) continue;
      notes.push({ action: entry.type || 'save', note: entryNote(entry, after) });
    } else if (!old.voided_at && entry.voided_at) {
      notes.push({ action: 'void', note: `Voided ${entryNote(entry, after)}` });
    } else if (!old.voided_at && !entry.voided_at) {
      if (entry.type === 'commission' && changedFares.has(entry.fare_id)) continue;
      const bits = [];
      if (old.amount_minor !== entry.amount_minor) bits.push(`amount ${money(old.amount_minor, after.meta?.currency)} to ${money(entry.amount_minor, after.meta?.currency)}`);
      if (old.business_date !== entry.business_date) bits.push(`date ${old.business_date} to ${entry.business_date}`);
      if (String(old.description || '') !== String(entry.description || '')) bits.push('note');
      if (entry.type === 'receipt' && old.payment_method !== entry.payment_method) bits.push('method');
      if (entry.type === 'expense' && old.category !== entry.category) bits.push('category');
      if (bits.length) notes.push({ action: 'edit', note: `Corrected ${entryNote(entry, after)} (${bits.join(', ')})` });
    }
  }
  const oldClients = new Map((before.clients || []).map((client) => [client.id, client]));
  for (const client of after.clients || []) {
    const old = oldClients.get(client.id);
    if (!old) notes.push({ action: 'client', note: `Client ${client.name} added` });
    else if (old.name !== client.name) notes.push({ action: 'client', note: `Client renamed to ${client.name}` });
    else if (old.is_active && !client.is_active) notes.push({ action: 'client', note: `Client ${client.name} deactivated` });
    else if (!old.is_active && client.is_active) notes.push({ action: 'client', note: `Client ${client.name} reactivated` });
    else if ((old.phone || '') !== (client.phone || '')) notes.push({ action: 'client', note: `Client ${client.name} phone updated` });
  }
  const oldVehicles = new Map((before.vehicles || []).map((vehicle) => [vehicle.id, vehicle]));
  for (const vehicle of after.vehicles || []) {
    const old = oldVehicles.get(vehicle.id);
    if (!old) notes.push({ action: 'vehicle', note: `Vehicle ${vehicle.plate || ''} added`.trim() });
    else if (old.plate !== vehicle.plate) notes.push({ action: 'vehicle', note: `Vehicle plate changed to ${vehicle.plate}` });
  }
  for (const vehicle of before.vehicles || []) {
    if (!(after.vehicles || []).some((item) => item.id === vehicle.id)) notes.push({ action: 'vehicle', note: `Vehicle ${vehicle.plate || ''} removed`.trim() });
  }
  const oldDrivers = new Map((before.drivers || []).map((driver) => [driver.id, driver]));
  for (const driver of after.drivers || []) {
    const old = oldDrivers.get(driver.id);
    if (!old) notes.push({ action: 'driver', note: `Driver ${driver.name} added` });
    else if (old.name !== driver.name) notes.push({ action: 'driver', note: `Driver renamed to ${driver.name}` });
  }
  if ((before.meta?.business || '') !== (after.meta?.business || '')) notes.push({ action: 'settings', note: `Business renamed to ${after.meta?.business || ''}` });
  if ((before.seq || 0) !== (after.seq || 0)) notes.push({ action: 'statement', note: `Statement sequence ${after.seq || 0}` });
  if ((before.lockMinutes || 0) !== (after.lockMinutes || 0)) notes.push({ action: 'settings', note: `Auto-lock set to ${after.lockMinutes} minutes` });
  if (!before.signing?.publicJwk && after.signing?.publicJwk && !notes.length) return { action: 'key', note: 'Signing key created' };
  if (!notes.length) return { action: 'save', note: 'Books saved' };
  return { action: notes[0].action, note: notes.slice(0, 4).map((item) => item.note).join('; ') };
}
