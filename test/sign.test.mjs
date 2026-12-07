// AST-Logs logo is integrated here: these checks cover signatures printed with the logo on A4 paper and Excel sheets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { a4Document, excelWorkbook } from '../src/export/documents.mjs';
import {
  createSigningKey, signPayload, verifyBlock, statementPayload, receiptsPayload, sealJson, readSignedBytes,
} from '../src/security/sign.mjs';

const logo = new Uint8Array(await readFile(new URL('../logo.jpg', import.meta.url)));

async function signedStatement() {
  const key = await createSigningKey();
  const payload = statementPayload({
    business: 'Noor Fleet',
    currency: 'AED',
    number: 'AST-2026-000001',
    client: 'Springs 15',
    from: '2026-10-01',
    to: '2026-10-30',
    rows: [{ date: '26-Oct-2026', notes: "Driver's note <b>", cashIn: null, cashOut: 120, balance: -120 }],
    summary: [['Total', 120], ['Balance', -120]],
  });
  const block = {
    v: 1,
    payload,
    signature: await signPayload(key.privateJwk, payload),
    publicJwk: key.publicJwk,
    fingerprint: key.fingerprint,
  };
  return { key, block };
}

test('a statement signature verifies against the vault key', async () => {
  const { key, block } = await signedStatement();
  const result = await verifyBlock(block, key.fingerprint);
  assert.equal(result.ok, true);
  assert.match(result.message, /Verified/);
  assert.equal(result.payload.client, 'Springs 15');
});

test('changing a signed amount fails verification', async () => {
  const { key, block } = await signedStatement();
  block.payload.rows[0].cashOut = 1;
  const result = await verifyBlock(block, key.fingerprint);
  assert.equal(result.ok, false);
  assert.match(result.message, /changed/);
});

test('a valid signature from another key is not treated as this vault', async () => {
  const { block } = await signedStatement();
  const other = await createSigningKey();
  const result = await verifyBlock(block, other.fingerprint);
  assert.equal(result.ok, false);
  assert.match(result.message, /not made by this vault/);
});

test('A4 paper and Excel keep a signature that round-trips', async () => {
  const { key, block } = await signedStatement();
  const json = sealJson(block);
  const html = a4Document({
    kind: 'cashbook',
    title: 'Springs 15',
    asOf: '30-Oct-2026',
    logoHref: 'data:image/jpeg;base64,AAAA',
    currency: 'AED',
    docNo: 'AST-2026-000001',
    rows: block.payload.rows,
    summary: block.payload.summary,
    thanks: 'Thanks for your business',
    sealJson: json,
    sealFingerprint: key.fingerprint,
  });
  assert.match(html, /AST-Logs logo/);
  assert.match(html, /Digitally signed/);
  const fromHtml = readSignedBytes(new TextEncoder().encode(html));
  assert.equal((await verifyBlock(fromHtml, key.fingerprint)).ok, true);

  const bytes = excelWorkbook([{
    name: 'Statement',
    rows: [
      ['Date', 'Notes', 'Cash Out', 'Balance'],
      ['26-Oct-2026', 'Home - Office - Home', 120, -120],
      ['ASTSIG1:' + json],
    ],
  }], logo);
  const fromSheet = readSignedBytes(bytes);
  assert.equal((await verifyBlock(fromSheet, key.fingerprint)).ok, true);

  const slips = receiptsPayload({ business: 'Noor Fleet', currency: 'AED', client: 'Springs 15', from: '2026-10-01', to: '2026-10-30', slips: [{ number: 'RCT-1', date: '2026-10-28', method: 'cash', amount: 60, note: '' }] });
  assert.equal(slips.kind, 'receipts');
  assert.equal(slips.slips[0].amount, 60);
});
