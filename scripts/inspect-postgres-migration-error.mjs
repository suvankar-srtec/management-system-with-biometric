// Only prints known failure categories. Never prints private log contents.
import {readdirSync,readFileSync} from 'node:fs';
import {migrationFailureCategory} from '../lib/postgres-migration.mjs';
const directory='/var/backups/enacsys';
const files=readdirSync(directory).filter(name=>/^rehearsal-\d+\.private-error\.log$/.test(name)).sort().reverse();
console.log(JSON.stringify({privateLogFound:!!files.length,reason:files.length?migrationFailureCategory(readFileSync(directory+'/'+files[0],'utf8')):'NO_COMMAND_ERROR_LOG'},null,2));
