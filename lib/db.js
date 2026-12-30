import 'server-only';
import {createDatabaseClient} from './database-client.mjs';
export function database() {
  return createDatabaseClient();
}
