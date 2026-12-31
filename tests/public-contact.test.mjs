import test from 'node:test';
import assert from 'node:assert/strict';
import {publicContact} from '../lib/public-contact.mjs';

const valid = {name: 'Test Visitor', phone: '+91 90000 00000', email: 'visitor@example.com'};
const request = (body = valid, headers = {}) => new Request('https://enacsys.in/api/contact', {method: 'POST', headers: {'content-type': 'application/json', origin: 'https://enacsys.in', ...headers}, body: JSON.stringify(body)});
const configuration = {token: 'test-private-token', from: 'Enacsys <noreply@example.com>'};
const defaults = {getConfiguration: () => configuration, limit: () => true, recipient: 'team@example.com'};

test('contact sends only to the configured team with the visitor as reply-to', async () => {
  let delivery;
  const response = await publicContact(request({...valid, to: 'attacker@example.com'}), {...defaults, fetcher: async (url, options) => {delivery = {url, ...JSON.parse(options.body)}; return Response.json({id: 'sent'});}});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {ok: true});
  assert.deepEqual(delivery.to, ['team@example.com']);
  assert.equal(delivery.reply_to, valid.email);
  assert.match(delivery.text, /Test Visitor/);
});

test('contact validates names, email and phone before sending', async () => {
  for (const body of [{...valid, name: ''}, {...valid, name: 'Header\r\nInjection'}, {...valid, email: 'invalid'}, {...valid, phone: '+91'}, {...valid, phone: '1234567890123456'}, null, []]) {
    const response = await publicContact(request(body), {...defaults, fetcher: () => {throw Error('Must not send');}});
    assert.equal(response.status, 400);
  }
});

test('cross-origin and invalid content types are rejected', async () => {
  assert.equal((await publicContact(request(valid, {origin: 'https://other.example'}), defaults)).status, 403);
  assert.equal((await publicContact(request(valid, {'sec-fetch-site': 'cross-site'}), defaults)).status, 403);
  assert.equal((await publicContact(request(valid, {'content-type': 'text/plain'}), defaults)).status, 415);
});

test('honeypot submissions never send mail', async () => {
  let sends = 0;
  const response = await publicContact(request({...valid, website: 'spam.example'}), {...defaults, fetcher: () => sends++});
  assert.equal(response.status, 200);
  assert.equal(sends, 0);
});

test('contact rejects oversized bodies and malformed JSON', async () => {
  assert.equal((await publicContact(request({...valid, extra: 'x'.repeat(5000)}), defaults)).status, 413);
  const malformed = new Request('https://enacsys.in/api/contact', {method: 'POST', headers: {'content-type': 'application/json'}, body: '{'});
  assert.equal((await publicContact(malformed, defaults)).status, 400);
});

test('missing configuration and provider failures show safe actionable errors', async () => {
  assert.equal((await publicContact(request(), {...defaults, getConfiguration: () => null})).status, 503);
  for (const fetcher of [async () => Response.json({error: 'private provider detail'}, {status: 403}), async () => Response.json({}), async () => {throw Error('private token');}]) {
    const response = await publicContact(request(), {...defaults, fetcher});
    assert.equal(response.status, 502);
    assert.doesNotMatch(JSON.stringify(await response.json()), /private/);
  }
});

test('public form rate limit blocks repeated sends', async () => {
  const options = {...defaults, fetcher: async () => Response.json({id: 'sent'})};
  delete options.limit;
  const now = Date.now();
  for (let i = 0; i < 4; i++) assert.equal((await publicContact(request(valid, {'x-real-ip': '192.0.2.41'}), {...options, now})).status, 200);
  assert.equal((await publicContact(request(valid, {'x-real-ip': '192.0.2.41'}), {...options, now})).status, 429);
  assert.equal((await publicContact(request(valid, {'x-real-ip': '192.0.2.41'}), {...options, now: now + 16 * 60 * 1000})).status, 200);
});
