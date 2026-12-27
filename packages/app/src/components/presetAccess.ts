/**
 * Whether the person starting a conversation picks a token-quota preset.
 * Staff and admins do; everyone else gets the default. 'unknown' while
 * auth.me is still loading: deciding then showed staff the non-staff modal
 * for a moment and let them start without a preset (B45).
 */
export function presetAccess(
  role: string | null | undefined,
  rolePending: boolean
): 'unknown' | 'staff' | 'default' {
  if (rolePending) return 'unknown';
  return role === 'STAFF' || role === 'ADMIN' ? 'staff' : 'default';
}
