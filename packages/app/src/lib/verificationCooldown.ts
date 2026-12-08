export const EMAIL_RESEND_COOLDOWN_MS = 30_000;

export function getResendSecondsRemaining(cooldownUntil: number, now: number): number {
  return Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
}
