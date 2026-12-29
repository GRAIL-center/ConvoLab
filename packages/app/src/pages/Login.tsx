import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
  updateProfile,
} from 'firebase/auth';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTRPC } from '../api/trpc';
import { apiUrl, publicUrl } from '../lib/apiUrl';
import { isNativeApp, nativeAuthHeaders, setAuthToken, startNativeSignIn } from '../lib/authToken';
import { firebaseAuth, firebaseAuthConfigured } from '../lib/firebase';
import {
  getSignupPasswordError,
  getSignupPasswordRequirements,
  MIN_SIGNUP_PASSWORD_LENGTH,
} from '../lib/passwordValidation';
import { EMAIL_RESEND_COOLDOWN_MS, getResendSecondsRemaining } from '../lib/verificationCooldown';

type Mode = 'signin' | 'signup' | 'reset';

function authErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code;
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account already uses that email. Try signing in instead.';
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Email or password is incorrect.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/weak-password':
      return 'Choose a password with at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a little and try again.';
    case 'auth/network-request-failed':
      return 'Could not reach Firebase. Check your connection and try again.';
    default:
      return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
  }
}

function safeNext(value: string | null): string {
  if (!value?.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/home';
  try {
    const target = new URL(value, window.location.origin);
    if (target.origin !== window.location.origin) return '/home';
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return '/home';
  }
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const trpc = useTRPC();
  const { data: authData } = useQuery(trpc.auth.me.queryOptions());
  const initialMode = searchParams.get('mode') === 'signup' ? 'signup' : 'signin';
  const next = safeNext(searchParams.get('next'));
  const [mode, setMode] = useState<Mode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pendingVerification, setPendingVerification] = useState<User | null>(null);
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [resendCooldownUntil, setResendCooldownUntil] = useState<number | null>(null);
  const [resendCooldownSeconds, setResendCooldownSeconds] = useState(0);
  const [message, setMessage] = useState<string | null>(
    searchParams.get('verified') === '1'
      ? 'Email verified. Sign in to continue.'
      : searchParams.get('reset') === '1'
        ? 'Password updated. Sign in with your new password.'
        : null
  );
  const [error, setError] = useState<string | null>(() => {
    const oauthError = searchParams.get('error');
    if (oauthError === 'oauth_failed' || oauthError === 'google_fetch_failed') {
      return 'Google sign-in could not be completed. Please try again.';
    }
    return null;
  });
  const [busy, setBusy] = useState(false);
  const passwordRequirements = getSignupPasswordRequirements(password);
  const passwordGuidance = getSignupPasswordError(password) ?? 'Password meets all requirements.';

  useEffect(() => {
    if (resendCooldownUntil === null) {
      setResendCooldownSeconds(0);
      return;
    }

    const updateRemaining = () => {
      const remaining = getResendSecondsRemaining(resendCooldownUntil, Date.now());
      setResendCooldownSeconds(remaining);
      return remaining;
    };

    if (updateRemaining() === 0) return;
    const intervalId = window.setInterval(() => {
      if (updateRemaining() === 0) window.clearInterval(intervalId);
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [resendCooldownUntil]);

  const resetVerificationFlow = () => {
    setPendingVerification(null);
    setResetEmailSent(false);
    setResendCooldownUntil(null);
    setResendCooldownSeconds(0);
  };

  useEffect(() => {
    if (authData?.user && authData.user.role !== 'GUEST') {
      navigate(next, { replace: true });
    }
  }, [authData, navigate, next]);

  const actionCodeSettings = {
    url: publicUrl(`/login?${mode === 'reset' ? 'reset=1' : 'verified=1'}`),
    handleCodeInApp: false,
  };

  const exchangeSession = async (user: User) => {
    await user.reload();
    if (!user.emailVerified) {
      setPendingVerification(user);
      setMessage('Verify your email from the link we sent, then return here and sign in again.');
      return;
    }

    const idToken = await user.getIdToken(true);
    const response = await fetch(apiUrl('/api/auth/firebase/session'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', ...nativeAuthHeaders() },
      body: JSON.stringify({ idToken }),
    });
    const result = (await response.json().catch(() => ({}))) as {
      authToken?: string;
      error?: string;
    };
    if (!response.ok) {
      if (result.error === 'firebase_auth_unavailable') {
        throw new Error("Email sign-in isn't available right now. Please continue with Google.");
      }
      if (result.error === 'email_uses_other_sign_in') {
        if (firebaseAuth) await signOut(firebaseAuth);
        throw new Error('This email already signs in with Google. Use Continue with Google.');
      }
      throw new Error('Could not finish signing in. Please try again.');
    }
    if (isNativeApp()) {
      if (!result.authToken) throw new Error('The server did not return a native session.');
      setAuthToken(result.authToken);
    }
    const authMeQuery = trpc.auth.me.queryOptions();
    await queryClient.cancelQueries({ queryKey: authMeQuery.queryKey, exact: true });
    const refreshedAuth = await queryClient.fetchQuery({ ...authMeQuery, staleTime: 0 });
    if (!refreshedAuth.user || refreshedAuth.user.role === 'GUEST') {
      throw new Error('Your ConvoLab session could not be refreshed. Please try signing in again.');
    }
    navigate(next, { replace: true });
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (!firebaseAuth) {
      setError('Firebase Auth is not configured. Add the VITE_FIREBASE_* values for the app.');
      return;
    }
    if (mode === 'signup') {
      const passwordError = getSignupPasswordError(password);
      if (passwordError) {
        setError(passwordError);
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'reset') {
        setResetEmailSent(true);
        setResendCooldownUntil(Date.now() + EMAIL_RESEND_COOLDOWN_MS);
        await sendPasswordResetEmail(firebaseAuth, email.trim(), actionCodeSettings);
        setMessage('If an account exists for that address, a password reset link is on its way.');
      } else if (mode === 'signup') {
        const credential = await createUserWithEmailAndPassword(
          firebaseAuth,
          email.trim(),
          password
        );
        setPendingVerification(credential.user);
        setResendCooldownUntil(Date.now() + EMAIL_RESEND_COOLDOWN_MS);
        if (name.trim()) await updateProfile(credential.user, { displayName: name.trim() });
        await sendEmailVerification(credential.user, actionCodeSettings);
        setMessage('Check your email for a verification link. Verify it before signing in.');
      } else {
        const credential = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
        await exchangeSession(credential.user);
      }
    } catch (submitError) {
      const code = (submitError as { code?: string })?.code;
      if (
        mode === 'reset' &&
        (code === 'auth/user-not-found' || code === 'auth/invalid-credential')
      ) {
        setMessage('If an account exists for that address, a password reset link is on its way.');
      } else {
        setError(authErrorMessage(submitError));
      }
    } finally {
      setBusy(false);
    }
  };

  const resendVerification = async () => {
    if (!firebaseAuth || !pendingVerification || Date.now() < (resendCooldownUntil ?? 0)) {
      return;
    }
    setError(null);
    setMessage(null);
    setResendCooldownUntil(Date.now() + EMAIL_RESEND_COOLDOWN_MS);
    setBusy(true);
    try {
      await sendEmailVerification(pendingVerification, actionCodeSettings);
      setMessage('A new verification link has been sent.');
    } catch (resendError) {
      setError(authErrorMessage(resendError));
    } finally {
      setBusy(false);
    }
  };

  const resendPasswordReset = async () => {
    if (!firebaseAuth || !resetEmailSent || Date.now() < (resendCooldownUntil ?? 0)) return;
    setError(null);
    setMessage(null);
    setResendCooldownUntil(Date.now() + EMAIL_RESEND_COOLDOWN_MS);
    setBusy(true);
    try {
      await sendPasswordResetEmail(firebaseAuth, email.trim(), actionCodeSettings);
      setMessage('If an account exists for that address, a password reset link is on its way.');
    } catch (resetError) {
      const code = (resetError as { code?: string })?.code;
      if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
        setMessage('If an account exists for that address, a password reset link is on its way.');
      } else {
        setError(authErrorMessage(resetError));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = () => {
    if (isNativeApp()) {
      startNativeSignIn().catch((signInError) => {
        setError(authErrorMessage(signInError));
      });
      return;
    }
    window.location.assign(apiUrl(`/api/auth/google?next=${encodeURIComponent(next)}`));
  };

  const heading = !firebaseAuthConfigured
    ? 'Sign in'
    : mode === 'signup'
      ? 'Create your account'
      : mode === 'reset'
        ? 'Reset password'
        : 'Sign in';

  return (
    // Top and bottom insets keep Back and the logo clear of the iPhone status
    // bar and home bar inside the app; both are 0 in a browser.
    <main className="min-h-screen bg-[#f7faf9] px-4 pb-[calc(3rem+env(safe-area-inset-bottom))] pt-[calc(1.75rem+env(safe-area-inset-top))] text-[#1a1916] dark:bg-[#11110f] dark:text-[#f2efe7] sm:pt-[calc(3rem+env(safe-area-inset-top))]">
      <div className="mx-auto w-full max-w-md">
        {/* The app has no browser Back button, so the page needs its own way out. */}
        <div className="mb-8 grid grid-cols-[1fr_auto_1fr] items-center">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
            className="justify-self-start text-sm text-[#7a756c] transition hover:text-[#1a1916] dark:text-[#a6a195] dark:hover:text-[#f2efe7]"
          >
            Back
          </button>
          <Link to="/" className="flex items-center justify-center gap-2">
            <img src="/convolab-logo.svg" alt="" className="h-6 w-6" />
            <span className="font-semibold tracking-[-0.02em]">ConvoLab</span>
          </Link>
        </div>

        <section className="rounded-2xl border border-black/10 bg-white p-7 shadow-sm dark:border-white/10 dark:bg-[#20201d] sm:p-9">
          <h1 className="text-center font-[Newsreader,Georgia,serif] text-3xl font-medium">
            {heading}
          </h1>
          <p className="mt-2 text-center text-sm text-[#7a756c] dark:text-[#a6a195]">
            {firebaseAuthConfigured
              ? mode === 'reset'
                ? 'We’ll email you a link to choose a new password.'
                : 'Use your email and password, or continue with Google.'
              : "Email sign-in isn't available right now. Please continue with Google."}
          </p>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            className="mt-7 w-full rounded-xl border border-black/15 px-4 py-3 text-sm font-semibold transition hover:bg-black/[0.03] dark:border-white/15 dark:hover:bg-white/[0.04]"
          >
            Continue with Google
          </button>

          {error && (
            <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
          {message && (
            <output className="mt-4 block text-sm text-[#28746b] dark:text-[#83c9be]">
              {message}
            </output>
          )}

          {firebaseAuthConfigured && (
            <>
              <div className="my-5 flex items-center gap-3 text-xs text-[#7a756c] dark:text-[#a6a195]">
                <span className="h-px flex-1 bg-black/10 dark:bg-white/10" />
                or email and password
                <span className="h-px flex-1 bg-black/10 dark:bg-white/10" />
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div>
                    <label htmlFor="name" className="mb-1.5 block text-sm font-medium">
                      Name (optional)
                    </label>
                    <input
                      id="name"
                      autoComplete="name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      className="w-full rounded-xl border border-black/15 bg-transparent px-4 py-3 text-base outline-none focus:border-[#328278] dark:border-white/15"
                    />
                  </div>
                )}
                <div>
                  <label htmlFor="email" className="mb-1.5 block text-sm font-medium">
                    Email
                  </label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    className="w-full rounded-xl border border-black/15 bg-transparent px-4 py-3 text-base outline-none focus:border-[#328278] dark:border-white/15"
                  />
                </div>
                {mode !== 'reset' && (
                  <div>
                    <label htmlFor="password" className="mb-1.5 block text-sm font-medium">
                      Password
                    </label>
                    <input
                      id="password"
                      type="password"
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      minLength={mode === 'signup' ? MIN_SIGNUP_PASSWORD_LENGTH : undefined}
                      required
                      aria-describedby={mode === 'signup' ? 'password-requirements' : undefined}
                      aria-invalid={
                        mode === 'signup' && password.length > 0
                          ? !passwordRequirements.hasMinimumLength ||
                            !passwordRequirements.hasUppercase ||
                            !passwordRequirements.hasLowercase
                          : undefined
                      }
                      className="w-full rounded-xl border border-black/15 bg-transparent px-4 py-3 text-base outline-none focus:border-[#328278] dark:border-white/15"
                    />
                    {mode === 'signup' && (
                      <p
                        id="password-requirements"
                        aria-live="polite"
                        className="mt-1.5 text-xs text-[#7a756c] dark:text-[#a6a195]"
                      >
                        {passwordGuidance}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy || !firebaseAuthConfigured || (mode === 'reset' && resetEmailSent)}
                  className="w-full rounded-xl bg-[#328278] px-4 py-3 text-sm font-semibold text-white transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#eeeae1] dark:text-[#151513]"
                >
                  {busy
                    ? 'Please wait…'
                    : mode === 'signup'
                      ? 'Create account'
                      : mode === 'reset'
                        ? resetEmailSent
                          ? 'Reset email requested'
                          : 'Send reset link'
                        : 'Sign in with email'}
                </button>
              </form>

              {pendingVerification && (
                <button
                  type="button"
                  onClick={resendVerification}
                  disabled={busy || resendCooldownSeconds > 0}
                  className="mt-4 w-full text-sm text-[#28746b] underline disabled:opacity-50 dark:text-[#83c9be]"
                >
                  {resendCooldownSeconds > 0
                    ? `Resend verification email in ${resendCooldownSeconds}s`
                    : 'Resend verification email'}
                </button>
              )}

              {mode === 'reset' && resetEmailSent && (
                <button
                  type="button"
                  onClick={resendPasswordReset}
                  disabled={busy || resendCooldownSeconds > 0 || !firebaseAuthConfigured}
                  className="mt-4 w-full text-sm text-[#28746b] underline disabled:opacity-50 dark:text-[#83c9be]"
                >
                  {resendCooldownSeconds > 0
                    ? `Resend password reset email in ${resendCooldownSeconds}s`
                    : 'Resend password reset email'}
                </button>
              )}

              <div className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm text-[#7a756c] dark:text-[#a6a195]">
                {mode === 'signin' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        resetVerificationFlow();
                        setMode('signup');
                        setError(null);
                        setMessage(null);
                      }}
                      className="underline"
                    >
                      Create account
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        resetVerificationFlow();
                        setMode('reset');
                        setError(null);
                        setMessage(null);
                      }}
                      className="underline"
                    >
                      Forgot password?
                    </button>
                  </>
                )}
                {mode !== 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      resetVerificationFlow();
                      setMode('signin');
                      setError(null);
                      setMessage(null);
                    }}
                    className="underline"
                  >
                    Back to sign in
                  </button>
                )}
              </div>
            </>
          )}

          {!firebaseAuthConfigured && import.meta.env.DEV && (
            <p className="mt-5 text-center text-xs text-amber-800 dark:text-amber-200">
              Add the Firebase web config values to packages/app/.env.local, then restart Vite.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
