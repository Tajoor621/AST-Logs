// AST-Logs logo is integrated here: amounts parsed here are the figures printed with the logo.

export function toMinor(value) {
  let text = String(value ?? '').trim().replace(/\s/g, '');
  if (!text) throw new Error('Enter an amount such as 12.50');
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(text)) text = text.replace(/,/g, '');
  else if (text.includes(',') && !text.includes('.')) text = text.replace(',', '.');
  if (text.startsWith('.')) text = `0${text}`;
  const match = text.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) throw new Error('Enter an amount such as 12.50');
  const minor = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
  if (!Number.isSafeInteger(minor)) throw new Error('Amount is too large');
  return minor;
}
