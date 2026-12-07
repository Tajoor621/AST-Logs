// AST-Logs logo is integrated here: A4 paper and Excel sheets embed logo.jpg.
// Pure builders. No DOM, no network. Amounts in sheet rows are numbers.

const text = new TextEncoder();

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="AST-Logs logo"><rect width="64" height="64" rx="14" fill="#173b86"/><path d="M10 40h44" stroke="#d4b06a" stroke-width="2" stroke-linecap="round"/><path d="M16 38c2-8 6-12 10-12h14c6 0 9 4 11 12" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/><circle cx="22" cy="40" r="3.2" fill="#173b86" stroke="#fff" stroke-width="2"/><circle cx="44" cy="40" r="3.2" fill="#173b86" stroke="#fff" stroke-width="2"/></svg>`;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));

function safeText(value) {
  const s = String(value ?? '');
  return /^[=+\-@]/.test(s) ? `'${s}` : s;
}

function colName(index) {
  let n = index + 1;
  let s = '';
  while (n) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

// Stored ZIP (method 0). Excel opens it without a compression library.
export function zipStore(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  const time = (10 << 11);
  const date = (46 << 9) | (12 << 5) | 1;
  for (const file of files) {
    const name = text.encode(file.name);
    const data = file.data instanceof Uint8Array ? file.data : text.encode(file.data);
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length + data.length);
    const dv = new DataView(local.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(8, 0, true);
    dv.setUint16(10, time, true);
    dv.setUint16(12, date, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, data.length, true);
    dv.setUint32(22, data.length, true);
    dv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(data, 30 + name.length);
    parts.push(local);
    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);
    central.push(cen);
    offset += local.length;
  }
  let centralSize = 0;
  for (const c of central) centralSize += c.length;
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let p = 0;
  for (const part of parts) { out.set(part, p); p += part.length; }
  for (const c of central) { out.set(c, p); p += c.length; }
  out.set(eocd, p);
  return out;
}

function xmlCell(value, ref) {
  if (value == null || value === '') return '';
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}" s="2"><v>${value}</v></c>`;
  }
  if (typeof value === 'object') {
    const raw = value.v;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return `<c r="${ref}" s="${value.out ? 3 : 2}"><v>${raw}</v></c>`;
    }
    const style = value.header ? ' s="1"' : '';
    return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${esc(safeText(raw))}</t></is></c>`;
  }
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(safeText(value))}</t></is></c>`;
}

function sheetXml(rows, withLogo) {
  const start = withLogo ? 6 : 1;
  const body = rows.map((row, i) => {
    const r = start + i;
    const cells = (row || []).map((value, c) => xmlCell(value, `${colName(c)}${r}`)).join('');
    return `<row r="${r}">${cells}</row>`;
  }).join('');
  const spacer = withLogo
    ? '<row r="1" ht="18" customHeight="1"/><row r="2" ht="18" customHeight="1"/><row r="3" ht="18" customHeight="1"/><row r="4" ht="18" customHeight="1"/><row r="5" ht="8" customHeight="1"/>'
    : '';
  const drawing = withLogo ? '<drawing r:id="rId1"/>' : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetFormatPr defaultRowHeight="16"/>
<cols><col min="1" max="1" width="24" customWidth="1"/><col min="2" max="2" width="28" customWidth="1"/><col min="3" max="6" width="20" customWidth="1"/></cols>
<sheetData>${spacer}${body}</sheetData>
${drawing}
</worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF173B86"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF4B6C8"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="4" fontId="0" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFill="1"/>
</cellXfs>
</styleSheet>`;

function drawingXml() {
  const emu = 777240;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<xdr:oneCellAnchor>
<xdr:from><xdr:col>0</xdr:col><xdr:colOff>80000</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>40000</xdr:rowOff></xdr:from>
<xdr:ext cx="${emu}" cy="${emu}"/>
<xdr:pic>
<xdr:nvPicPr><xdr:cNvPr id="1" name="AST-Logs logo"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>
<xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu}" cy="${emu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>
</xdr:pic>
<xdr:clientData/>
</xdr:oneCellAnchor>
</xdr:wsDr>`;
}

function sheetName(name, used) {
  let base = String(name || 'Sheet').replace(/[\\/*?:\[\]]/g, ' ').trim().slice(0, 31) || 'Sheet';
  let n = base;
  let i = 2;
  while (used.has(n)) n = `${base.slice(0, 28)} ${i++}`;
  used.add(n);
  return n;
}

// sheets: [{ name, rows }] where a cell may be a number, string, or { v, header:true }.
// logoJpeg: Uint8Array of the AST-Logs logo, embedded on every sheet.
export function excelWorkbook(sheets, logoJpeg) {
  if (!sheets?.length) throw new Error('Excel workbook needs a sheet');
  const withLogo = logoJpeg instanceof Uint8Array && logoJpeg.length > 0;
  const used = new Set();
  const names = sheets.map((s) => sheetName(s.name, used));
  const files = [];
  const overrides = [
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
  ];
  const workbookRels = ['<Relationship Id="rStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'];
  const sheetTags = names.map((name, i) => `<sheet name="${esc(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('');
  names.forEach((name, i) => {
    const n = i + 1;
    overrides.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    workbookRels.push(`<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/>`);
    files.push({ name: `xl/worksheets/sheet${n}.xml`, data: sheetXml(sheets[i].rows || [], withLogo) });
    if (withLogo) {
      overrides.push(`<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
      files.push({ name: `xl/drawings/drawing${n}.xml`, data: drawingXml() });
      files.push({
        name: `xl/drawings/_rels/drawing${n}.xml.rels`,
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.jpg"/></Relationships>`,
      });
      files.push({
        name: `xl/worksheets/_rels/sheet${n}.xml.rels`,
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${n}.xml"/></Relationships>`,
      });
    }
  });
  if (withLogo) files.push({ name: 'xl/media/logo.jpg', data: logoJpeg });
  files.push(
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${withLogo ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : ''}${overrides.join('')}</Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetTags}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${workbookRels.join('')}</Relationships>` },
    { name: 'xl/styles.xml', data: STYLES },
  );
  return zipStore(files);
}

function money(n, currency) {
  const sign = n < 0 ? '−' : '';
  return `${sign}${Math.abs(Number(n) || 0).toFixed(2)} ${esc(currency || '')}`.trim();
}

function mark(logoHref) {
  if (logoHref) return `<img src="${esc(logoHref)}" alt="AST-Logs logo" width="84" height="84">`;
  return LOGO_SVG;
}

function plain(n) {
  if (n == null || n === '') return '';
  const v = Number(n);
  if (!Number.isFinite(v)) return '';
  const body = Number.isInteger(Math.abs(v)) ? String(Math.abs(v)) : Math.abs(v).toFixed(2);
  return v < 0 ? `-${body}` : body;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function prettyDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return iso || '';
  return `${Number(m[3])}-${MONTHS[Number(m[2]) - 1]}-${m[1]}`;
}

// Running balance is cash in minus cash out, in major units.
// Final balance equals -(opening + fares - receipts) / 100, the client balance with the sign flipped.
export function cashbookFrom(st) {
  let pos = 0;
  const rows = [];
  const major = (minor) => Number((Number(minor) / 100).toFixed(2));
  if (st.opening) {
    const owed = st.opening > 0;
    const amt = Math.abs(st.opening);
    pos = -st.opening;
    rows.push({
      date: prettyDate(st.from),
      notes: 'Opening balance',
      cashIn: owed ? null : major(amt),
      cashOut: owed ? major(amt) : null,
      balance: major(pos),
    });
  }
  for (const e of st.lines || []) {
    const cashIn = e.type === 'receipt' ? e.amount_minor : 0;
    const cashOut = e.type === 'fare' ? e.amount_minor : 0;
    pos += cashIn - cashOut;
    const written = String(e.description || '').trim();
    const notes = e.type === 'fare'
      ? (written || 'Fare')
      : [written, e.payment_method].filter(Boolean).join(' · ') || 'Payment';
    rows.push({
      date: prettyDate(e.business_date),
      notes,
      cashIn: cashIn ? major(cashIn) : null,
      cashOut: cashOut ? major(cashOut) : null,
      balance: major(pos),
    });
  }
  const totalOutMinor = Math.round(rows.reduce((s, r) => s + (r.cashOut || 0) * 100, 0));
  const totalInMinor = Math.round(rows.reduce((s, r) => s + (r.cashIn || 0) * 100, 0));
  const summary = [['Total', major(totalOutMinor)]];
  if (totalInMinor) summary.push(['Received', major(totalInMinor)]);
  summary.push(['Balance', major(pos)]);
  return { rows, summary, asOf: prettyDate(st.to), title: st.name || '', closing: major(pos) };
}

const CASHBOOK_CSS = `
.cashbook{color:#111;background:#fff;padding:6mm 0 10mm;font:12pt Calibri,"Segoe UI",Arial,sans-serif}
.cashbook .mark{display:flex;justify-content:center;margin-top:4mm}
.cashbook .mark img,.cashbook .mark svg{width:16mm;height:16mm;border-radius:3.5mm}
.cashbook h1{text-align:center;font-size:18pt;letter-spacing:.06em;margin:8mm 0 8mm;font-weight:700;color:#111}
.cashbook .asof{margin:0 0 5mm;font-size:11pt;color:#111}
.cashbook table{width:100%;border-collapse:collapse;display:table;white-space:normal;overflow:visible}
.cashbook th{background:#d9d9d9;border:1px solid #8d8d8d;padding:2mm 2.2mm;text-align:left;font-weight:650;font-size:11pt;letter-spacing:0;text-transform:none;color:#111}
.cashbook td{border:1px solid #b5b5b5;padding:2mm 2.2mm;background:#fff;color:#111;vertical-align:middle}
.cashbook td.out{background:#f4b6c8}
.cashbook .num,.cashbook th.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.cashbook h2{font-size:13pt;margin:8mm 0 3mm;font-weight:700;color:#111}
.cashbook .sum{width:70mm;margin:0 0 0 22mm}
.cashbook .thanks{margin-top:12mm;font-size:12pt}
.cashbook .docno{margin:2mm 0 0;color:#64748b;font-size:9pt}
`;

// Cash-book statement: centered name, date, Cash In / Cash Out / Balance. AST-Logs logo sits above the title.
export function cashbookMarkup(doc) {
  const title = esc(String(doc.title || 'Statement').toUpperCase());
  const body = (doc.rows || []).map((r) => {
    const hasOut = r.cashOut != null && r.cashOut !== '';
    return `<tr><td>${esc(r.date)}</td><td>${esc(r.notes)}</td><td class="num">${esc(plain(r.cashIn))}</td><td class="num${hasOut ? ' out' : ''}">${hasOut ? esc(plain(r.cashOut)) : ''}</td><td class="num">${esc(plain(r.balance))}</td></tr>`;
  }).join('');
  const summary = (doc.summary || []).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${esc(plain(v))}</td></tr>`).join('');
  const tail = [doc.docNo, doc.currency].filter(Boolean).join(' · ');
  return `<section class="cashbook">
<div class="mark">${mark(doc.logoHref)}</div>
<h1>${title}</h1>
<p class="asof">${esc(doc.asOf || '')}</p>
<table>
<thead><tr><th>Date</th><th>Notes</th><th class="num">Cash In</th><th class="num">Cash Out</th><th class="num">Balance</th></tr></thead>
<tbody>${body || '<tr><td colspan="5">No lines in this period.</td></tr>'}</tbody>
</table>
<h2>Summary</h2>
<table class="sum"><tbody>${summary}</tbody></table>
<p class="thanks">${esc(doc.thanks || 'Thanks for your business')}</p>
${tail ? `<p class="docno">${esc(tail)}</p>` : ''}
</section>`;
}

function sealMarkup(doc) {
  if (!doc.sealJson) return '';
  const note = doc.sealFingerprint ? `<p class="docno">Digitally signed · ${esc(doc.sealFingerprint)}</p>` : '';
  return `${note}<script type="application/json" id="ast-signature">${doc.sealJson}</script>`;
}

function cashbookPage(doc) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(doc.docNo || doc.title || 'AST-Logs statement')}</title>
<style>
@page{size:A4;margin:14mm}
*{box-sizing:border-box}
html,body{margin:0;background:#fff;color:#111}
.page{width:182mm;margin:0 auto}
${CASHBOOK_CSS}
.noprint{position:sticky;top:0;background:#173b86;color:#fff;padding:8px 12px;display:flex;gap:8px;align-items:center}
.noprint button{background:#fff;color:#173b86;border:0;border-radius:8px;padding:8px 12px;font:inherit;font-weight:700}
@media print{.noprint{display:none}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.page{width:auto}}
</style>
</head>
<body>
<div class="noprint"><button onclick="print()">Print A4</button><span>AST-Logs logo · clean A4 paper</span></div>
<main class="page">${cashbookMarkup(doc)}${sealMarkup(doc)}</main>
</body>
</html>`;
}

// Clean A4 stationery. No app chrome. logoHref should be a data URL so a shared file still shows the AST-Logs logo.
export function a4Document(doc) {
  if (doc.kind === 'cashbook') return cashbookPage(doc);
  const logo = mark(doc.logoHref);
  const meta = (doc.meta || []).map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
  const head = (doc.columns || []).map((c, i) => `<th class="${i === doc.columns.length - 1 ? 'num' : ''}">${esc(c)}</th>`).join('');
  const body = (doc.rows || []).map((row) => `<tr>${row.map((cell, i) => {
    const last = i === row.length - 1;
    const shown = last && typeof cell === 'number' ? money(cell, doc.currency) : esc(cell);
    return `<td class="${last ? 'num' : ''}">${shown}</td>`;
  }).join('')}</tr>`).join('');
  const totals = (doc.totals || []).map(([k, v], i, arr) => `<tr class="${i === arr.length - 1 ? 'close' : ''}"><td>${esc(k)}</td><td class="num">${typeof v === 'number' ? money(v, doc.currency) : esc(v)}</td></tr>`).join('');
  const slips = doc.slips;
  const slipHtml = slips ? slips.map((s) => `<article class="slip">
    <header class="band">${logo}<div><div class="biz">${esc(doc.business || 'AST-Logs')}</div><div class="product">AST-Logs · Fleet & Accounts</div></div></header>
    <p class="kicker">Official receipt</p>
    <h1>${esc(s.number)}</h1>
    <dl>
      <div><dt>Date</dt><dd>${esc(s.date)}</dd></div>
      <div><dt>Received from</dt><dd>${esc(s.client)}</dd></div>
      <div><dt>Method</dt><dd>${esc(s.method || '—')}</dd></div>
      <div><dt>Currency</dt><dd>${esc(doc.currency || '')}</dd></div>
    </dl>
    <p class="amount">${money(s.amount, doc.currency)}</p>
    ${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}
    <p class="sign">Received with thanks.</p>
    <footer>${esc(doc.footer || '')}</footer>
  </article>`).join('') : '';
  const tableHtml = slips ? '' : `<table><thead><tr>${head}</tr></thead><tbody>${body || '<tr><td colspan="4">No lines in this period.</td></tr>'}</tbody></table>
    <table class="totals">${totals}</table>
    <p class="foot">${esc(doc.footer || '')}</p>`;
  const letter = slips ? '' : `<header class="band">${logo}<div><div class="biz">${esc(doc.business || 'AST-Logs')}</div><div class="product">AST-Logs · Fleet & Accounts</div><h1>${esc(doc.heading || 'Document')}</h1><p class="docno">${esc(doc.docNo || '')}</p></div></header><section class="meta">${meta}</section>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(doc.docNo || doc.heading || 'AST-Logs')}</title>
<style>
@page{size:A4;margin:14mm}
*{box-sizing:border-box}
html,body{margin:0;background:#fff;color:#172033}
body{font:11.5pt "Segoe UI",Calibri,Arial,sans-serif}
.page{width:182mm;margin:0 auto;padding:8mm 0 12mm}
.band{display:flex;gap:6mm;align-items:center;border-bottom:2.5px solid #173b86;padding-bottom:4mm;margin-bottom:6mm}
.band img,.band svg{width:22mm;height:22mm;border-radius:4mm;flex:none}
.biz{font-size:16pt;font-weight:700;color:#173b86;line-height:1.1}
.product{font-size:9pt;letter-spacing:.08em;text-transform:uppercase;color:#2457d6;margin-top:1mm}
h1{font-size:13.5pt;margin:2mm 0 0;font-weight:650}
.docno{margin:1mm 0 0;color:#475569;font-size:10pt}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:2mm 8mm;margin:0 0 6mm}
.meta span{display:block;font-size:8.5pt;letter-spacing:.06em;text-transform:uppercase;color:#64748b}
table{width:100%;border-collapse:collapse}
th{text-align:left;font-size:8.5pt;letter-spacing:.06em;text-transform:uppercase;color:#2457d6;border-bottom:1.5px solid #173b86;padding:2mm 2mm 1.5mm}
td{padding:2.2mm 2mm;border-bottom:1px solid #e6ebf2;vertical-align:top}
.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.totals{width:78mm;margin:6mm 0 0 auto}
.totals td{border-bottom:1px solid #e6ebf2}
.totals .close td{border-bottom:0;border-top:2px solid #173b86;font-weight:700;color:#173b86;font-size:12.5pt}
.foot,.slip footer{margin-top:8mm;font-size:8.5pt;color:#64748b}
.slip{border:1px solid #d5deea;border-radius:3mm;padding:10mm;margin:0 0 8mm;break-after:page;page-break-after:always;min-height:150mm}
.slip:last-child{break-after:auto;page-break-after:auto}
.kicker{margin:0;letter-spacing:.14em;text-transform:uppercase;color:#2457d6;font-size:9pt}
.slip h1{font-size:14pt;color:#173b86}
dl{display:grid;grid-template-columns:1fr 1fr;gap:3mm 8mm;margin:6mm 0}
dt{font-size:8pt;letter-spacing:.06em;text-transform:uppercase;color:#64748b}
dd{margin:0;font-weight:650}
.amount{font-size:22pt;font-weight:700;color:#173b86;margin:4mm 0}
.note{margin:0 0 6mm}
.sign{margin-top:12mm;border-top:1px solid #d5deea;padding-top:3mm;color:#334155}
.noprint{position:sticky;top:0;background:#173b86;color:#fff;padding:8px 12px;display:flex;gap:8px;align-items:center}
.noprint button{background:#fff;color:#173b86;border:0;border-radius:8px;padding:8px 12px;font:inherit;font-weight:700}
@media print{.noprint{display:none}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.page{width:auto;padding:0}}
</style>
</head>
<body>
<div class="noprint"><button onclick="print()">Print A4</button><span>AST-Logs logo · clean A4 paper</span></div>
<main class="page">
${letter}
${tableHtml}
${slipHtml}
${sealMarkup(doc)}
</main>
</body>
</html>`;
}
