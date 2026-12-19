// Connectivity probe only. Never acknowledge attendance uploads until durable
// storage and organization/person mappings have been implemented.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const supported = new Set(['cdata', 'getrequest', 'devicecmd']);
const reply = (body, status = 200) => new Response(body, {
  status,
  headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
});

async function probe(request, context) {
  const { path } = await context.params;
  const endpoint = path.length === 1 ? path[0].replace(/\.aspx$/, '') : '';
  if (!supported.has(endpoint)) return reply('Not found', 404);
  const serial = new URL(request.url).searchParams.get('SN') || '';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(serial)) return reply('Device serial required', 400);
  // Log only metadata. Do not read or log punches, names or biometric templates.
  console.info('ADMS connectivity probe', { endpoint, method: request.method });
  if (request.method === 'POST') {
    return new Response('TEST ONLY: uploads are not stored; retain records on device', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '300' },
    });
  }
  return reply('OK');
}

export const GET = probe;
export const POST = probe;
