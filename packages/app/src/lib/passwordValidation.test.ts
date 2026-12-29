import { describe, expect, it } from 'vitest';
import { getSignupPasswordError, getSignupPasswordRequirements } from './passwordValidation';

describe('signup password validation', () => {
  it('requires a non-empty password with the minimum length and both letter cases', () => {
    expect(getSignupPasswordError('')).toBe('Enter a password.');
    expect(getSignupPasswordError('short')).toContain('at least 6 characters');
    expect(getSignupPasswordError('lowercase1')).toContain('uppercase letter');
    expect(getSignupPasswordError('UPPERCASE1')).toContain('lowercase letter');
    expect(getSignupPasswordError('MixedCase1')).toBeNull();
  });

  it('reports live requirements without including the password value', () => {
    expect(getSignupPasswordRequirements('mixed')).toEqual({
      hasMinimumLength: false,
      hasUppercase: false,
      hasLowercase: true,
    });
    expect(getSignupPasswordError('mixed')).not.toContain('mixed');
  });
});
