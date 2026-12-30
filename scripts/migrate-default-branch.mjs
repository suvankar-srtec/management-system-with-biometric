import {createDatabaseClient as neon} from '../lib/database-client.mjs';
import {ensureGymSubscriptionSchema} from './gym-subscription-schema.mjs';
if(!process.env.DATABASE_URL)process.loadEnvFile('.env.local');
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL is required');
await ensureGymSubscriptionSchema(neon(process.env.DATABASE_URL));
console.log('Default branch support installed. Accounts and existing branch limits preserved.');
