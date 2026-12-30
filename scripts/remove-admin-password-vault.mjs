// Removes reveal copies only. Existing login hashes and accounts stay intact.
import {readFileSync,writeFileSync,renameSync,chmodSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {resolve} from 'node:path';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
process.umask(0o077);
const file=resolve('.env.local'),original=readFileSync(file,'utf8');
const settings=parseEnv(original);
if(!settings.DATABASE_URL)throw Error('DATABASE_NOT_CONFIGURED');
const sql=neon(settings.DATABASE_URL);
await sql`DROP TABLE IF EXISTS public.admin_password_vault`;
const updated=original.replace(/^[\t ]*(?:export[\t ]+)?ADMIN_PASSWORD_VAULT_KEY[\t ]*=.*(?:\r?\n|$)/gm,'');
if(updated!==original){
 writeFileSync(file+'.without-password-vault',updated,{mode:0o600});
 renameSync(file+'.without-password-vault',file);
}
chmodSync(file,0o600);
console.log('Password reveal copies and local reveal key removed. Login hashes were preserved.');
