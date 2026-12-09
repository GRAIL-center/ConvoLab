export const MIN_SIGNUP_PASSWORD_LENGTH = 6;

export type SignupPasswordRequirements = {
  hasMinimumLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
};

export function getSignupPasswordRequirements(password: string): SignupPasswordRequirements {
  return {
    hasMinimumLength: password.length >= MIN_SIGNUP_PASSWORD_LENGTH,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
  };
}

export function getSignupPasswordError(password: string): string | null {
  if (!password) return 'Enter a password.';

  const requirements = getSignupPasswordRequirements(password);
  const missing: string[] = [];
  if (!requirements.hasMinimumLength) missing.push('at least 6 characters');
  if (!requirements.hasUppercase) missing.push('one uppercase letter (A–Z)');
  if (!requirements.hasLowercase) missing.push('one lowercase letter (a–z)');
  return missing.length > 0 ? `Password must include ${missing.join(', ')}.` : null;
}
