const RESET_PATH = '/reset-password';

/**
 * Where a password-reset email link should continue.
 * Supabase falls back to the Site URL when a reset redirect is not allowed,
 * so a reset token can land on any page. Send it to the reset page and keep
 * the token in the URL fragment, which the browser never sends to a server.
 * Returns null when the page is not a reset link landing.
 */
export function passwordRecoveryTarget(location: { pathname: string; search: string; hash: string }): string | null {
  if (location.pathname === RESET_PATH) return null;
  const query = new URLSearchParams(location.search);
  const fragment = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (query.get('type') !== 'recovery' && fragment.get('type') !== 'recovery') return null;
  return `${RESET_PATH}${location.search}${location.hash}`;
}
