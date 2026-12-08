// AST-Logs logo is integrated here: these checks cover the signed audit chain behind the logo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sha256Hex } from '../src/domain/sha256.mjs';
import { appendAudit, verifyAudit, booksDigest, auditExport, describeChange } from '../src/domain/audit.mjs';
import { createSigningKey } from '../src/security/sign.mjs';

test('sha256 matches the known empty and abc digests', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const oracle = createHash('sha256').update('AST-Logs audit').digest('hex');
  assert.equal(sha256Hex('AST-Logs audit'), oracle);
});

const books = () => ({
  seq: 1,
  lockMinutes: 10,
  meta: { business: 'Noor Fleet', currency: 'AED' },
  clients: [{ id: 'c1', name: 'Springs 15', opening_balance_minor: 0, default_fare_minor: 0, is_active: true }],
  entries: [],
  vehicles: [],
  drivers: [],
  audit: [],
});

test('a signed chain verifies, and an edited amount does not', async () => {
  const data = books();
  data.signing = await createSigningKey();
  data.entries.push({ id: 'f1', type: 'fare', client_id: 'c1', business_date: '2026-10-26', amount_minor: 12000, voided_at: null });
  data.audit = await appendAudit(data, { at: '2026-10-26T09:00:00.000Z', action: 'fare', note: 'Fare 120.00 AED' });
  const ok = await verifyAudit(data);
  assert.equal(ok.ok, true);
  assert.equal(ok.errors.length, 0);
  assert.equal(data.audit[0].prev, '');
  assert.equal(data.audit[0].books, booksDigest(data));

  data.entries[0].amount_minor = 100;
  const tampered = await verifyAudit(data);
  assert.equal(tampered.ok, false);
  assert.ok(tampered.errors.some((error) => error.code === 'chain-tip'));
});

test('rewriting a block or its signature breaks the chain', async () => {
  const data = books();
  data.signing = await createSigningKey();
  data.audit = await appendAudit(data, { at: '2026-10-26T09:00:00.000Z', action: 'save', note: 'Books saved' });
  data.entries.push({ id: 'r1', type: 'receipt', client_id: 'c1', business_date: '2026-10-28', amount_minor: 5000, voided_at: null });
  data.audit = await appendAudit(data, { at: '2026-10-28T09:00:00.000Z', action: 'receipt', note: 'Payment 50.00 AED' });
  data.audit[0].note = 'Changed history';
  const broken = await verifyAudit(data, { allowTipDrift: true });
  assert.equal(broken.ok, false);
  assert.ok(broken.errors.some((error) => error.code === 'chain'));

  const fresh = books();
  fresh.signing = data.signing;
  fresh.audit = await appendAudit(fresh, { at: '2026-10-26T09:00:00.000Z', action: 'save', note: 'Books saved' });
  fresh.audit[0].sig = fresh.audit[0].sig.slice(0, -2) + (fresh.audit[0].sig.endsWith('a') ? 'b' : 'a');
  const forged = await verifyAudit(fresh, { allowTipDrift: true });
  assert.equal(forged.ok, false);
  assert.ok(forged.errors.some((error) => error.code === 'chain' || error.code === 'chain-sig'));
});

test('an empty chain is a warning, and the export hides the private key', async () => {
  const data = books();
  const report = await verifyAudit(data);
  assert.equal(report.ok, true);
  assert.ok(report.warnings.some((warning) => warning.code === 'chain-new'));
  data.signing = await createSigningKey();
  const exported = auditExport(data);
  assert.equal(exported.kind, 'ast-logs-audit');
  assert.equal(JSON.stringify(exported).includes(data.signing.privateJwk.d), false);
});

test('describeChange names the fare and a later void', () => {
  const before = books();
  const added = books();
  added.entries.push({ id: 'f1', type: 'fare', client_id: 'c1', amount_minor: 12000, voided_at: null });
  assert.match(describeChange(before, added).note, /Fare 120\.00 AED for Springs 15/);
  const voided = structuredClone(added);
  voided.entries[0].voided_at = '2026-10-29T00:00:00.000Z';
  assert.match(describeChange(added, voided).note, /^Voided Fare/);
});

test('describeChange names a correction', () => {
  const before = books();
  before.entries.push({ id: 'f1', type: 'fare', client_id: 'c1', amount_minor: 12000, business_date: '2026-10-26', description: 'old', voided_at: null });
  const after = structuredClone(before);
  after.entries[0].amount_minor = 15000;
  assert.match(describeChange(before, after).note, /Corrected Fare 150\.00 AED/);
  assert.match(describeChange(before, after).note, /120\.00 AED to 150\.00 AED/);
});
