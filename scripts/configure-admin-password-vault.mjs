import {readFileSync,copyFileSync,writeFileSync,renameSync,chmodSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {neon} from '@neondatabase/serverless';
process.umask(0o077);
const file=resolve('.env.local'),original=readFileSync(file,'utf8'),settings=parseEnv(original);
if(!settings.DATABASE_URL)throw Error('DATABASE_NOT_CONFIGURED');
if(settings.ADMIN_PASSWORD_VAULT_KEY&&!/^[a-f0-9]{64}$/i.test(settings.ADMIN_PASSWORD_VAULT_KEY))throw Error('Existing vault key is invalid; nothing changed.');
const sql=neon(settings.DATABASE_URL);
await sql`CREATE TABLE IF NOT EXISTS admin_password_vault(admin_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,password_hash TEXT NOT NULL,ciphertext TEXT NOT NULL,updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
if(!settings.ADMIN_PASSWORD_VAULT_KEY){
 copyFileSync(file,'/etc/enacsys/password-vault-env-before-'+Date.now());
 const updated=original+(original.endsWith('\n')?'':'\n')+'ADMIN_PASSWORD_VAULT_KEY='+randomBytes(32).toString('hex')+'\n';
 writeFileSync(file+'.vault-new',updated,{mode:0o600});renameSync(file+'.vault-new',file);
}
chmodSync(file,0o600);
console.log('Admin password reveal configured. Existing hash-only passwords require a reset; no passwords were changed.');
