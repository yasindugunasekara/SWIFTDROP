'use client';
import { useEffect } from 'react';
import { passwordRecoveryTarget } from '../../lib/password-recovery';

// A reset email link can land on the home or login page. Move it to the
// reset page before anything else reads the token. replace() swaps out the
// landing entry instead of adding another token-bearing history entry.
export default function PasswordRecoveryRedirect() {
  useEffect(() => {
    const target = passwordRecoveryTarget(window.location);
    if (target) window.location.replace(target);
  }, []);
  return null;
}
