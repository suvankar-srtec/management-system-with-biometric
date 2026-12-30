import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureBiometricVaultSchema} from './biometric-vault-schema.mjs';
env.loadEnvConfig(process.cwd());
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL is required');
try{await ensureBiometricVaultSchema(neon(process.env.DATABASE_URL));console.log('Encrypted fingerprint backup schema and future deletion/restoration jobs installed. No existing fingerprint was deleted.');}
catch(error){console.error('Fingerprint lifecycle migration failed',{code:error.code||'MIGRATION_FAILED'});process.exitCode=1;}
