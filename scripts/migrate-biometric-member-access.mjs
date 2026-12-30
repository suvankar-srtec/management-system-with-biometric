import env from '@next/env';
import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureBiometricSchema} from './biometric-schema.mjs';
env.loadEnvConfig(process.cwd());
if(!process.env.DATABASE_URL)throw Error('DATABASE_NOT_CONFIGURED');
const sql=neon(process.env.DATABASE_URL),ddl=[];
const capture=(parts,...values)=>({parts,values});
capture.transaction=async queries=>{ddl.push(...queries);};
await ensureBiometricSchema(capture);
const projection=ddl.find(query=>query.parts.join('').includes('CREATE OR REPLACE FUNCTION process_biometric_event('));
if(!projection)throw Error('ATTENDANCE_PROJECTION_NOT_FOUND');
await sql.transaction([
 sql`ALTER TABLE biometric_name_updates ADD COLUMN IF NOT EXISTS access_enabled BOOLEAN`,
 sql(projection.parts,...projection.values)
]);
console.log('Member access synchronization and attendance eligibility installed. No accounts, templates or attendance were deleted.');
