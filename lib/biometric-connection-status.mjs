export const READER_DISCONNECT_AFTER_MS=15000;
export function readerNetworkState(lastContact,now=Date.now()){
 const contact=Date.parse(lastContact||'');
 return Number.isFinite(contact)&&contact<=now+60000&&now-contact<READER_DISCONNECT_AFTER_MS?'connected':'disconnected';
}
export function readerConnectionStatus(device,now=Date.now()){
 if(!device.receiver_registered_hash||device.receiver_registered_hash!==device.token_hash)return 'Configuring cloud';
 if(!device.enabled)return 'Cloud ready';
 const contact=Date.parse(device.device_contact_at||'');
 return Number.isFinite(contact)&&contact<=now+60000&&now-contact<120000?'Connected':'Waiting for device';
}
