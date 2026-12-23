'use client';
export default function BiometricConnectionDialog({config,onClose}){
 return <div className="modal-overlay"><section className="modal-card biometric-connection-dialog" role="dialog" aria-modal="true" aria-labelledby="biometricSavedTitle"><h2 id="biometricSavedTitle">Device saved</h2><p>Connecting <strong>{config.serial}</strong> to the cloud automatically.</p><p>You can close this window. Device info shows its connection status.</p><div className="actions"><button type="button" onClick={onClose}>Close</button></div></section></div>;
}
