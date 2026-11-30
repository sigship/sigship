// SIGSHIP email: one branded layout for every message the site sends, and a MIME writer for Cloudflare's send_email.
// Inline CSS and tables only, so it looks the same in Gmail, Outlook and Apple Mail. No outside images: the logo is
// drawn with table cells, so it shows even when a mail client blocks pictures. Every message also has a plain-text part.

export const BRAND = {
  bg: '#0b1324', card: '#121c33', border: '#26304a', fg: '#f3f5f8', muted: '#9aa6bd',
  blue: '#1f4fd1', go: '#4ade80', amber: '#f5c518', red: '#f06a5a',
  font: "Inter,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif", mono: "'JetBrains Mono',ui-monospace,Menlo,Consolas,monospace",
};
const SITE = 'https://sigship.dev';
export const SUPPORT = 'support@sigship.dev';

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// The flag on a staff, as table cells: pole, blue field, white square. Same shape as the logo on the site.
const flag = () => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr>
<td style="width:3px;background:${BRAND.fg};border-radius:2px" rowspan="3"></td>
<td style="width:9px;height:7px;background:${BRAND.blue}"></td><td style="width:10px;height:7px;background:${BRAND.blue}"></td><td style="width:9px;height:7px;background:${BRAND.blue}"></td></tr>
<tr><td style="height:7px;background:${BRAND.blue}"></td><td style="height:7px;background:#ffffff"></td><td style="height:7px;background:${BRAND.blue}"></td></tr>
<tr><td style="height:7px;background:${BRAND.blue}"></td><td style="height:7px;background:${BRAND.blue}"></td><td style="height:7px;background:${BRAND.blue}"></td></tr></table>`;

export const wordmark = () => `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="vertical-align:middle;padding-right:10px">${flag()}</td><td style="vertical-align:middle;font:800 19px/1 ${BRAND.font};letter-spacing:-.02em;color:${BRAND.fg}">SIGSHIP</td></tr></table>`;

export const button = (label, url) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 4px"><tr><td style="border-radius:999px;background:${BRAND.blue}"><a href="${esc(url)}" style="display:inline-block;padding:13px 26px;font:700 15px/1 ${BRAND.font};color:#ffffff;text-decoration:none;border-radius:999px">${esc(label)}</a></td></tr></table>`;

// A big, copyable code or ID: sign-in codes, ticket numbers, licence key hints.
export const codeBox = (code, label = '') => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:18px 0"><tr><td style="padding:18px;border:1px solid ${BRAND.border};border-radius:14px;background:${BRAND.bg};text-align:center">${label ? `<div style="font:600 11px/1.4 ${BRAND.font};letter-spacing:.12em;text-transform:uppercase;color:${BRAND.muted};margin-bottom:6px">${esc(label)}</div>` : ''}<div style="font:700 26px/1.2 ${BRAND.mono};letter-spacing:.14em;color:${BRAND.fg}">${esc(code)}</div></td></tr></table>`;

// Label and value rows, for the details of a report or an order.
export const details = (rows) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:16px 0;border-collapse:collapse">${rows
  .filter(([, v]) => v !== undefined && v !== null && String(v) !== '')
  .map(([k, v]) => `<tr><td style="padding:9px 12px 9px 0;border-top:1px solid ${BRAND.border};font:600 13px/1.5 ${BRAND.font};color:${BRAND.muted};vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:9px 0;border-top:1px solid ${BRAND.border};font:14px/1.5 ${BRAND.font};color:${BRAND.fg};word-break:break-word">${esc(v)}</td></tr>`)
  .join('')}</table>`;

// Plain text to safe paragraphs, keeping line breaks.
export const paragraphs = (text) => String(text ?? '').split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;font:15px/1.65 ${BRAND.font};color:${BRAND.fg}">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

// The whole message. `body` is trusted HTML built with the helpers above; everything else is escaped here.
export function layout({ title, preheader = '', eyebrow = '', heading, body, footerNote = '' }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.bg};color:${BRAND.fg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${BRAND.bg}">${esc(preheader)}&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BRAND.bg}"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
<tr><td style="padding:4px 4px 22px"><a href="${SITE}" style="text-decoration:none">${wordmark()}</a></td></tr>
<tr><td style="background:${BRAND.card};border:1px solid ${BRAND.border};border-radius:18px;padding:30px 28px">
<div style="height:4px;width:56px;border-radius:4px;background:${BRAND.blue};margin:0 0 20px"></div>
${eyebrow ? `<div style="font:700 11px/1.4 ${BRAND.font};letter-spacing:.14em;text-transform:uppercase;color:${BRAND.go};margin:0 0 8px">${esc(eyebrow)}</div>` : ''}
<h1 style="margin:0 0 16px;font:800 24px/1.25 ${BRAND.font};letter-spacing:-.02em;color:${BRAND.fg}">${esc(heading)}</h1>
${body}
</td></tr>
<tr><td style="padding:22px 6px 0;font:12px/1.7 ${BRAND.font};color:${BRAND.muted}">${footerNote ? `${esc(footerNote)}<br>` : ''}Questions? Reply to this email or write to <a href="mailto:${SUPPORT}" style="color:${BRAND.muted}">${SUPPORT}</a>. Help: <a href="${SITE}/support/" style="color:${BRAND.muted}">sigship.dev/support</a><br>© ${new Date().getUTCFullYear()} SIGSHIP by Zoof04 Inc. · <a href="${SITE}" style="color:${BRAND.muted}">sigship.dev</a></td></tr>
</table></td></tr></table></body></html>`;
}

// ---------- MIME, for the send_email binding ----------
const b64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/.{1,76}/g, '$&\r\n');
};
const header = (value) => String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
const word = (value) => (/^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(value)))}?=`);

// A complete message with a text and an HTML part. Addresses are bare (local@domain); names are optional.
export function mime({ from, fromName = 'SIGSHIP', to, replyTo, subject, text, html, messageId, date = new Date() }) {
  const boundary = `sigship-${crypto.randomUUID()}`;
  const lines = [
    `From: ${word(header(fromName))} <${header(from)}>`,
    `To: <${header(to)}>`,
    ...(replyTo ? [`Reply-To: <${header(replyTo)}>`] : []),
    `Subject: ${word(header(subject))}`,
    `Date: ${date.toUTCString()}`,
    `Message-ID: <${messageId || crypto.randomUUID()}@sigship.dev>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(text),
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(html),
    `--${boundary}--`,
    '',
  ];
  return lines.join('\r\n');
}
