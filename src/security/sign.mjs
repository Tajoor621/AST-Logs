// AST-Logs logo is integrated here: signed A4 paper and Excel files still carry the logo.
// ECDSA P-256 over a canonical JSON payload. The private key never leaves the encrypted books.

const text = new TextEncoder();

function bytesToB64url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function b64urlToBytes(value) {
  const pad = value.length % 4 === 0 ? '' : '='.repeat(4 - (value.length % 4));
  const bin = atob(String(value).replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function canonicalBytes(payload) {
  return text.encode(JSON.stringify(payload));
}

function publicOnly(jwk) {
  return { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y };
}

export async function fingerprint(publicJwk) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', text.encode(`${publicJwk.crv}:${publicJwk.x}:${publicJwk.y}`)));
  const hex = [...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return hex.match(/.{4}/g).join('-');
}

export async function createSigningKey() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const publicJwk = publicOnly(await crypto.subtle.exportKey('jwk', pair.publicKey));
  return { publicJwk, privateJwk, fingerprint: await fingerprint(publicJwk) };
}

export function statementPayload({ business, currency, number, client, from, to, rows, summary }) {
  return { v: 1, kind: 'statement', business: business || '', currency: currency || '', number: number || '', client: client || '', from: from || '', to: to || '', rows: rows || [], summary: summary || [] };
}

export function receiptsPayload({ business, currency, client, from, to, slips }) {
  return { v: 1, kind: 'receipts', business: business || '', currency: currency || '', client: client || '', from: from || '', to: to || '', slips: slips || [] };
}

export async function signPayload(privateJwk, payload) {
  const key = await crypto.subtle.importKey('jwk', privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, canonicalBytes(payload)));
  return bytesToB64url(sig);
}

export async function verifyPayload(publicJwk, payload, signature) {
  try {
    const key = await crypto.subtle.importKey('jwk', publicOnly(publicJwk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64urlToBytes(signature), canonicalBytes(payload));
  } catch {
    return false;
  }
}

// Safe to drop inside HTML. Angle brackets cannot close the script tag.
export function sealJson(block) {
  return JSON.stringify(block).replace(/</g, '\\u003c');
}

export async function verifyBlock(block, expectedFingerprint) {
  if (!block || block.v !== 1 || !block.payload || !block.signature || !block.publicJwk) {
    return { ok: false, message: 'This file has no AST-Logs signature.' };
  }
  const fp = await fingerprint(block.publicJwk);
  if (fp !== block.fingerprint) return { ok: false, message: 'The signature block was altered.' };
  const math = await verifyPayload(block.publicJwk, block.payload, block.signature);
  if (!math) return { ok: false, message: 'This file was changed after it was signed.' };
  if (!expectedFingerprint) return { ok: false, message: 'The signature is valid, but this vault has no signing key yet. Export once from this device, or restore the backup that signed the file.' };
  if (fp !== expectedFingerprint) return { ok: false, message: `The signature is valid, but it was not made by this vault (${fp}).` };
  return { ok: true, message: `Verified. Signed by this vault · ${fp}`, payload: block.payload };
}

function unescapeXml(value) {
  const amp = '&';
  return String(value)
    .replaceAll(amp + 'lt;', '<')
    .replaceAll(amp + 'gt;', '>')
    .replaceAll(amp + 'quot;', '"')
    .replaceAll(amp + 'apos;', "'")
    .replaceAll(amp + '#39;', "'")
    .replaceAll(amp + 'amp;', amp);
}

function unzipStored(buf) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const files = [];
  let p = 0;
  while (p + 30 <= buf.length) {
    const sig = view.getUint32(p, true);
    if (sig === 0x06054b50 || sig === 0x02014b50) break;
    if (sig !== 0x04034b50) throw new Error('This Excel file was rewritten and cannot be verified. Use the original download or the A4 file.');
    const method = view.getUint16(p + 8, true);
    const size = view.getUint32(p + 18, true);
    const nameLen = view.getUint16(p + 26, true);
    const extra = view.getUint16(p + 28, true);
    const start = p + 30 + nameLen + extra;
    if (method !== 0) throw new Error('This Excel file was rewritten and cannot be verified. Use the original download or the A4 file.');
    files.push({ name: new TextDecoder().decode(buf.subarray(p + 30, p + 30 + nameLen)), data: buf.subarray(start, start + size) });
    p = start + size;
  }
  return files;
}

function xmlTexts(xml) {
  const out = [];
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let m = re.exec(xml);
  while (m) {
    out.push(unescapeXml(m[1]));
    m = re.exec(xml);
  }
  return out;
}

function parseSeal(raw) {
  let block;
  try { block = JSON.parse(raw); } catch { throw new Error('The signature block is unreadable.'); }
  return block;
}

export function readSignedBytes(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (data.length >= 2 && data[0] === 0x50 && data[1] === 0x4b) {
    const texts = unzipStored(data).flatMap((file) => (file.name.startsWith('xl/worksheets/') ? xmlTexts(new TextDecoder().decode(file.data)) : []));
    const hit = texts.find((t) => t.startsWith('ASTSIG1:'));
    if (!hit) throw new Error('This file has no AST-Logs signature.');
    return parseSeal(hit.slice('ASTSIG1:'.length));
  }
  const html = new TextDecoder().decode(data);
  const m = html.match(/id="ast-signature">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('This file has no AST-Logs signature.');
  return parseSeal(m[1]);
}
