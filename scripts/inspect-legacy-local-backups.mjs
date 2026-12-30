// Read-only recovery inventory. Never prints rows, templates, keys or passwords.
import {existsSync,readdirSync,statSync,openSync,readSync,closeSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
const roots=['/var/www/fitness-biometric/data','/var/www/fitness/data','/var/lib/fitness-adms','/var/lib/fitness-biometric','/var/lib/fitness-mm-adms','/var/www/fitness-biometric/backups','/var/backups/fitness-biometric','/var/backups/fitness','/root/backups'];
const candidates=[];
function inspect(path,depth=0){
 if(depth>4||candidates.length>=100||!existsSync(path))return;
 for(const entry of readdirSync(path,{withFileTypes:true})){
  if(candidates.length>=100)break;
  if(entry.isSymbolicLink())continue;
  const file=join(path,entry.name);
  if(entry.isDirectory()){if(!['node_modules','.git','.next'].includes(entry.name))inspect(file,depth+1);continue;}
  if(!entry.isFile()||! /\.(sqlite3?|db|dump|backup|sql)(?:\.gz)?$/i.test(entry.name))continue;
  const info=statSync(file),header=Buffer.alloc(16);const fd=openSync(file,'r');try{readSync(fd,header,0,16,0);}finally{closeSync(fd);}
  const item={file,bytes:info.size,modified:info.mtime.toISOString(),format:header.toString().startsWith('SQLite format 3')?'sqlite':header.toString().startsWith('PGDMP')?'postgres-archive':'other'};
  if(item.format==='sqlite'){
   let db;try{db=new DatabaseSync(file,{readOnly:true});item.tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(({name})=>({name,count:db.prepare('SELECT count(*) AS count FROM "'+name.replaceAll('"','""')+'"').get().count}));}catch{item.readable=false;}finally{db?.close();}
  }
  candidates.push(item);
 }
}
for(const root of roots)inspect(root);
console.log(JSON.stringify({readOnly:true,checkedRoots:roots,candidates},null,2));
