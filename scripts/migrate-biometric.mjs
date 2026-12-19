import env from '@next/env';
import {neon} from '@neondatabase/serverless';
import {ensureBiometricSchema} from './biometric-schema.mjs';
env.loadEnvConfig(process.cwd());
if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL is required');
try{await ensureBiometricSchema(neon(process.env.DATABASE_URL));console.log('Biometric schema ready. Existing records preserved.');}
catch(error){console.error('Biometric migration failed',{code:error.code||'MIGRATION_FAILED'});process.exitCode=1;}
