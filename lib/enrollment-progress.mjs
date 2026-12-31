export function enrollmentProgress(ticket,now=Date.now()){
 const credential=ticket.enrollment_method==='face'?'face capture':'fingerprint';
 if(ticket.verified_at)return {status:'verified'};
 if(ticket.dispatched_at)return {status:'enrolling'};
 const created=Date.parse(ticket.command_created_at||''),seconds=Number.isFinite(created)?Math.max(0,Math.floor((now-created)/1000)):0;
 if(ticket.remote_id){
  if(ticket.receiver_ready===false)return {status:'waiting',message:'The reader is still connecting to the cloud.',issue:seconds>=15?'Cloud setup has not completed. Check Device info before retrying.':null};
  const contact=Date.parse(ticket.device_contact_at||'');
  if(Number.isFinite(contact)&&now-contact>120000)return {status:'waiting',message:'Waiting for the reader to reconnect.',issue:'The reader is offline. Check its network and ADMS settings.'};
  if(seconds>=15)return {status:'waiting',message:'Waiting for the reader to collect the enrollment request.',issue:'The reader has not started enrollment yet. You can retry; no '+credential+' has been verified.'};
  return {status:'waiting',message:'Enrollment queued. Waiting for the reader...'};
 }
 return {status:'waiting'};
}
