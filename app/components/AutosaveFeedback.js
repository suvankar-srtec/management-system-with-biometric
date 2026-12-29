'use client';
export default function AutosaveFeedback({state}){
 const errors=Object.entries(state.fields).filter(([,value])=>value.state==='error');
 return <div className="field-autosave-feedback" aria-live="polite">{errors.length?<div role="alert">{errors.map(([field,value])=><p key={field}>{value.message}</p>)}</div>:state.saving?<small role="status">Saving changes...</small>:null}</div>;
}
