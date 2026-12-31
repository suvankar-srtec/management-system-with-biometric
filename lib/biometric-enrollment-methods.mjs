// Shared presentation policy. Missing face metadata is not proof of support.
export function readerEnrollmentMethods(device) {
  const remote = device?.remote_enrollment_enabled === true;
  const reported = device?.capabilities?.methods;
  return {
    remote,
    face: remote && reported?.face === true && device?.fingerprint_expiry_guard !== true,
    faceKnown: typeof reported?.face === 'boolean',
    fingerprint: !!device && reported?.fingerprint !== false
  };
}

// Remote registration must be an explicit choice, even on fingerprint-only readers.
export function selectedEnrollmentMethod(methods, choice) {
  if (!methods.remote) return methods.fingerprint ? 'fingerprint' : '';
  return choice === 'face' && methods.face ? 'face' : choice === 'fingerprint' && methods.fingerprint ? 'fingerprint' : '';
}
