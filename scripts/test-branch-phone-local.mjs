// Install the test-only runtime with:
// npm install --prefix data/biometric/branch-guard-test --no-package-lock --ignore-scripts @electric-sql/pglite
import assert from 'node:assert/strict';
import {PGlite} from '../data/biometric/branch-guard-test/node_modules/@electric-sql/pglite/dist/index.js';
import {ensureBranchPhoneSchema} from './branch-phone-schema.mjs';
const db=new PGlite();
try{
 await db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,role TEXT,created_by INTEGER,location_id INTEGER,phone TEXT,name TEXT,archived_at TIMESTAMPTZ);
 CREATE TABLE members(id INTEGER PRIMARY KEY,admin_id INTEGER,location_id INTEGER,phone TEXT,name TEXT,archived_at TIMESTAMPTZ);
 CREATE TABLE gym_locations(id INTEGER PRIMARY KEY,admin_id INTEGER,name TEXT);
 INSERT INTO gym_locations VALUES(10,1,'Default branch'),(11,1,'Second'),(20,2,'Default branch');
 INSERT INTO users VALUES(1,'admin',NULL,NULL,'+919900000001','Company one',NULL),(2,'admin',NULL,NULL,'+919900000001','Company two',NULL),(101,'manager',1,10,'+919800001111','Legacy',NULL);
 INSERT INTO members VALUES(201,1,10,'+919800001111','Legacy duplicate',NULL);`);
 const sql=(parts,...values)=>({text:parts.reduce((text,part,i)=>text+part+(i<values.length?'$'+(i+1):''),''),values});
 sql.transaction=queries=>db.transaction(async tx=>{for(const query of queries)await tx.query(query.text,query.values);});await ensureBranchPhoneSchema(sql);
 const rejects=async query=>assert.rejects(db.exec(query),error=>error.code==='23505'&&error.message==='BRANCH_PHONE_IN_USE');
 await db.exec("UPDATE users SET name='Legacy retained' WHERE id=101");
 await rejects("INSERT INTO members VALUES(202,1,10,'+919800001111','Duplicate',NULL)");
 await db.exec("INSERT INTO users VALUES(102,'manager',1,10,'+919811111111','New manager',NULL)");
 await rejects("INSERT INTO members VALUES(203,1,10,'+919811111111','Duplicate staff number',NULL)");
 await db.exec("INSERT INTO members VALUES(204,1,11,'+919811111111','Other branch',NULL),(205,2,20,'+919811111111','Other company',NULL),(206,1,10,'+919822222222','Member',NULL)");
 await rejects("INSERT INTO users VALUES(103,'supervisor',1,10,'+919822222222','Duplicate member number',NULL)");
 await rejects("INSERT INTO members VALUES(207,1,10,'+919900000001','Admin phone duplicate',NULL)");
 await db.exec("INSERT INTO members VALUES(208,1,11,'+919900000001','Admin phone in other branch',NULL)");
 await db.exec("UPDATE users SET archived_at=now() WHERE id=102;INSERT INTO members VALUES(209,1,10,'+919811111111','Replacement',NULL)");
 await rejects("UPDATE users SET archived_at=NULL WHERE id=102");
 await rejects("UPDATE members SET location_id=10 WHERE id=204");
 await rejects("UPDATE members SET phone='+919822222222' WHERE id=209");
 await db.exec("UPDATE members SET name='Unchanged phone allowed' WHERE id=209;DELETE FROM members WHERE id=209;UPDATE users SET archived_at=NULL WHERE id=102");
 const {rows}=await db.query('SELECT count(*)::integer AS count FROM members WHERE id=201');assert.equal(rows[0].count,1);
 console.log('Local PostgreSQL: cross-role duplicates rejected; branch/company isolation, edits, archive/delete/reuse and legacy preservation passed. No production data accessed.');
}finally{await db.close();}
