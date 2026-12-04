// AST-Logs logo is integrated here: these checks require the mark on A4 paper and Excel sheets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { a4Document, excelWorkbook, cashbookFrom, LOGO_SVG } from '../src/export/documents.mjs';

const logo = new Uint8Array(await readFile(new URL('../logo.jpg', import.meta.url)));

test('A4 statement is clean paper and carries the AST-Logs logo', () => {
  const html = a4Document({
    heading: 'Client statement',
    docNo: 'AST-2026-000001',
    business: 'Noor Fleet',
    currency: 'AED',
    logoHref: 'data:image/jpeg;base64,AAAA',
    meta: [['Client', 'Amina'], ['Period', '2026-01-01 to 2026-01-31']],
    columns: ['Date', 'Item', 'Note', 'Amount'],
    rows: [['2026-01-04', 'Fare', 'Airport', 120.5], ['2026-01-06', 'Payment', 'cash', -40]],
    totals: [['Opening', 0], ['Closing', 80.5]],
    footer: 'This statement reflects direct fares only.',
  });
  assert.match(html, /size:\s*A4/);
  assert.match(html, /AST-Logs logo/);
  assert.match(html, /Noor Fleet/);
  assert.match(html, /AST-2026-000001/);
  assert.match(html, /120\.50 AED/);
  assert.match(html, /−40\.00 AED/);
  assert.equal(html.includes('<nav'), false);
  assert.equal(html.includes('data-act'), false);
  assert.match(LOGO_SVG, /AST-Logs logo/);
  const hostile = a4Document({
    heading: 'Client statement',
    business: '<script>alert(1)</script>',
    currency: 'AED',
    columns: ['Date', 'Item', 'Note', 'Amount'],
    rows: [['2026-01-04', 'Fare', 'ok', 1]],
    totals: [['Closing', 1]],
  });
  assert.equal(hostile.includes('<script>'), false);
  assert.ok(hostile.includes('&' + 'lt;script' + '&' + 'gt;'));
});

test('A4 receipts are one clean slip per payment', () => {
  const html = a4Document({
    business: 'Noor Fleet',
    currency: 'AED',
    footer: 'Private copy.',
    slips: [{ number: 'RCT-20260106-abcd', date: '2026-01-06', client: 'Amina & Co', method: 'cash', amount: 40, note: 'Shift' }],
  });
  assert.match(html, /Official receipt/);
  assert.ok(html.includes('Amina &' + 'amp; Co'));
  assert.match(html, /40\.00 AED/);
  assert.match(html, /class="slip"/);
});

test('Excel sheet embeds the AST-Logs logo and keeps amounts numeric', () => {
  const bytes = excelWorkbook([
    {
      name: 'Statement',
      rows: [
        [{ v: 'AST-Logs', header: true }],
        ['Client', 'Amina'],
        ['Date', 'Item', 'Note', 'Amount'],
        ['2026-01-04', 'Fare', '=cmd', 120.5],
      ],
    },
    { name: 'Receipts', rows: [[{ v: 'Receipts', header: true }], ['RCT-1', 'Amina', 40]] },
  ], logo);
  const dir = mkdtempSync(join(tmpdir(), 'ast-xlsx-'));
  const file = join(dir, 'book.xlsx');
  execFileSync('python3', ['-c', 'import sys; open(sys.argv[1],"wb").write(sys.stdin.buffer.read())', file], { input: bytes });
  const listing = execFileSync('unzip', ['-l', file], { encoding: 'utf8' });
  assert.match(listing, /xl\/media\/logo\.jpg/);
  assert.match(listing, /xl\/drawings\/drawing1\.xml/);
  assert.match(listing, /xl\/drawings\/drawing2\.xml/);
  const sheet = execFileSync('unzip', ['-p', file, 'xl/worksheets/sheet1.xml'], { encoding: 'utf8' });
  assert.match(sheet, /AST-Logs/);
  assert.match(sheet, /<v>120\.5<\/v>/);
  assert.ok(sheet.includes('&' + '#39;=cmd'));
  const drawing = execFileSync('unzip', ['-p', file, 'xl/drawings/drawing1.xml'], { encoding: 'utf8' });
  assert.match(drawing, /AST-Logs logo/);
  execFileSync('unzip', ['-t', file], { encoding: 'utf8' });
});

test('cash book balance matches the client ledger with the sign flipped', () => {
  const book = cashbookFrom({
    name: 'Springs 15',
    from: '2026-10-01',
    to: '2026-10-30',
    opening: 10000,
    lines: [
      { type: 'fare', business_date: '2026-10-26', amount_minor: 12000, description: 'Home - Office - Home' },
      { type: 'receipt', business_date: '2026-10-28', amount_minor: 6000, description: '', payment_method: 'cash' },
    ],
  });
  assert.equal(book.asOf, '30-Oct-2026');
  assert.equal(book.rows[0].notes, 'Opening balance');
  assert.equal(book.rows[0].cashOut, 100);
  assert.equal(book.rows[0].balance, -100);
  assert.equal(book.rows[1].notes, 'Home - Office - Home');
  assert.equal(book.rows[1].balance, -220);
  assert.equal(book.rows[2].cashIn, 60);
  assert.equal(book.rows[2].notes, 'cash');
  assert.equal(book.rows[2].balance, -160);
  assert.deepEqual(book.summary, [['Total', 220], ['Received', 60], ['Balance', -160]]);
  assert.equal(book.closing, -160);
});

test('cash book statement is the A4 paper layout and paints cash out pink', () => {
  const html = a4Document({
    kind: 'cashbook',
    title: 'Springs 15',
    asOf: '30-Oct-2026',
    rows: [
      { date: '26-Oct-2026', notes: 'Home - Office - Home', cashIn: null, cashOut: 120, balance: -120 },
      { date: '27-Oct-2026', notes: 'Office - Home', cashIn: null, cashOut: 60, balance: -180 },
    ],
    summary: [['Total', 180]],
    thanks: 'Thanks for your business',
    docNo: 'AST-2026-000001',
    currency: 'AED',
  });
  assert.match(html, /SPRINGS 15/);
  assert.match(html, /Cash Out/);
  assert.match(html, /Thanks for your business/);
  assert.match(html, /Home - Office - Home/);
  assert.match(html, /f4b6c8/i);
  assert.match(html, /AST-Logs logo/);
  assert.match(html, /size:\s*A4/);
  assert.equal(html.includes('<nav'), false);
  assert.equal(html.includes('data-act'), false);
  const bytes = excelWorkbook([{
    name: 'Statement',
    rows: [
      [{ v: 'Date', header: true }, { v: 'Cash Out', header: true }],
      ['26-Oct-2026', { v: 120, out: true }],
    ],
  }], logo);
  const dir = mkdtempSync(join(tmpdir(), 'ast-cash-'));
  const file = join(dir, 'book.xlsx');
  execFileSync('python3', ['-c', 'import sys; open(sys.argv[1],"wb").write(sys.stdin.buffer.read())', file], { input: bytes });
  const sheet = execFileSync('unzip', ['-p', file, 'xl/worksheets/sheet1.xml'], { encoding: 'utf8' });
  const styles = execFileSync('unzip', ['-p', file, 'xl/styles.xml'], { encoding: 'utf8' });
  assert.match(sheet, /s="3"/);
  assert.match(sheet, /<v>120<\/v>/);
  assert.match(styles, /FFF4B6C8/);
});

test('the app offers A4 paper, Excel, and share for statements and receipts', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /data-act="paper"/);
  assert.match(html, /data-act="sheet"/);
  assert.match(html, /data-act="share"/);
  assert.match(html, /paper:\s*async/);
  assert.match(html, /sheet:\s*async/);
  assert.match(html, /share:\s*async/);
  assert.match(html, /AST-Logs logo/);
  assert.match(html, /kind:\s*'cashbook'/);
  assert.match(html, /Thanks for your business/);
});
