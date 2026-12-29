import test from 'node:test';
import assert from 'node:assert/strict';
import {employeesApi} from '../lib/employees-api.js';
import {defaultOrganizationAccess} from '../lib/organization-access.mjs';
const request=(body,method='PATCH')=>new Request('https://app.test/api/employees',{method,headers:{'Content-Type':'application/json',origin:'https://app.test'},body:JSON.stringify({id:42,name:'Synthetic Employee',phone:'+919876543210',email:'',role:'supervisor',accountType:'employee',...body})});
test('disabled employee management blocks create and edit before database access',async()=>{
 const policy=defaultOrganizationAccess();policy.roles.employee.enabled=false;policy.roles.trainer.enabled=false;
 for(const method of ['POST','PATCH'])assert.equal((await employeesApi(request({},method),{id:8,role:'admin',organizationAccess:policy},()=>{throw Error('No database access expected');})).status,403);
});
test('enabled manager management remains available when employee roles are disabled',async()=>{
 const policy=defaultOrganizationAccess();policy.roles.employee.enabled=false;policy.roles.trainer.enabled=false;
 await assert.rejects(employeesApi(request({role:'manager',accountType:'manager',locationId:1},'POST'),{id:8,role:'admin',organizationAccess:policy},()=>{throw Error('Reached authorized manager database lookup');}),/Reached authorized manager/);
});
test('a custom designation cannot bypass disabled manager permissions during an edit',async()=>{
 const policy=defaultOrganizationAccess();policy.roles.manager.enabled=false;let calls=0;
 const response=await employeesApi(request({accountType:undefined,employeeRoleId:3}),{id:8,role:'admin',organizationAccess:policy},async()=>{calls++;if(calls===1)return [{id:42,created_by:8,role:'supervisor',location_id:1}];if(calls===2)return [{id:3,name:'Shift manager',base_role:'manager'}];throw Error('Must not write disabled manager role');});
 assert.equal(response.status,403);assert.equal(calls,2);
});
