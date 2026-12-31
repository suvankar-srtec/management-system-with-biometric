import {createHash} from 'node:crypto';
import {emailConfiguration, normalizeEmail} from './email-otp.mjs';

const attempts = new Map();
const WINDOW = 15 * 60 * 1000;
const MAX_BODY = 4096;
const reply = (data, status = 200) => Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});

// Bounded process-local protection for the public, single-instance VPS form.
function allowRequest(request, now) {
  for (const [key, value] of attempts) if (value.expires <= now) attempts.delete(key);
  const address = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const key = createHash('sha256').update(address).digest('hex');
  const entry = attempts.get(key);
  if (entry && entry.count >= 4) return false;
  if (!entry && attempts.size >= 10000) return false;
  attempts.set(key, {count: (entry?.count || 0) + 1, expires: entry?.expires || now + WINDOW});
  return true;
}

export async function publicContact(request, {getConfiguration = emailConfiguration, fetcher = fetch, now = Date.now(), limit = allowRequest, recipient = process.env.CONTACT_TO_EMAIL || 'info@digigraptek.com'} = {}) {
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') return reply({error: 'Please send your enquiry from this website.'}, 403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({error: 'Invalid form submission.'}, 415);
  if (!limit(request, now)) return reply({error: 'Too many enquiries. Please try again later or email us directly.'}, 429);
  let body;
  try {
    const reader = request.body?.getReader();
    if (!reader) throw Error();
    const chunks = []; let bytes = 0;
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY) {await reader.cancel(); return reply({error: 'The form is too large.'}, 413);}
      chunks.push(Buffer.from(value));
    }
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error();
  } catch {return reply({error: 'Invalid form submission.'}, 400);}
  if (body.website) return reply({ok: true}); // Honeypot: never send automated submissions.
  let name, phone, email, to;
  try {
    name = typeof body.name === 'string' ? body.name.trim() : '';
    phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    email = normalizeEmail(body.email);
    to = normalizeEmail(recipient);
    if (!name || name.length > 100 || /[\r\n\x00-\x1f]/.test(name) || !email || !to || !/^\+?[\d ()-]{7,25}$/.test(phone) || phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 15) throw Error();
  } catch {return reply({error: 'Enter your name, a valid mobile number and email address.'}, 400);}
  const configuration = getConfiguration();
  if (!configuration) return reply({error: 'The contact form is temporarily unavailable. Please email info@digigraptek.com.'}, 503);
  try {
    const response = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + configuration.token, 'Content-Type': 'application/json'},
      body: JSON.stringify({from: configuration.from, to: [to], reply_to: email, subject: 'New Enacsys website enquiry', text: `An enquiry was submitted through the Enacsys website.\n\nName: ${name}\nMobile: ${phone}\nEmail: ${email}\n\nPlease contact this person about Enacsys.`}),
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok || !(await response.json()).id) throw Error();
    return reply({ok: true});
  } catch {return reply({error: 'We could not confirm your enquiry was sent. Please email info@digigraptek.com or try again later.'}, 502);}
}
