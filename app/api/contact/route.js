import {publicContact} from '../../../lib/public-contact.mjs';

export const runtime = 'nodejs';
export async function POST(request) {
  return publicContact(request);
}
