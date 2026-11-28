import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { ChevronDown, ChevronUp, Info, LogOut, Mail, ShieldCheck } from 'lucide-react';
import {
  auth,
  ensureUserProfileDocs,
  facebookProvider,
  githubProvider,
  googleProvider,
} from '../firebase';

interface AuthGatePanelProps {
  user: User | null;
  title?: string;
  subtitle?: string;
}

export const AuthGatePanel: React.FC<AuthGatePanelProps> = ({
  user,
  title = 'Developer & Account Sign In',
  subtitle = 'Sign in with Google, GitHub, Facebook, or Email & Password to manage API keys or track submitted updates.',
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loadingProvider, setLoadingProvider] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showSetupGuide, setShowSetupGuide] = useState(false);

  const handlePopupLogin = async (providerName: 'google' | 'github' | 'facebook') => {
    setError('');
    setNotice('');
    setLoadingProvider(providerName);
    try {
      const provider =
        providerName === 'google'
          ? googleProvider
          : providerName === 'github'
            ? githubProvider
            : facebookProvider;
      const cred = await signInWithPopup(auth, provider);
      if (cred.user.emailVerified) {
        await ensureUserProfileDocs(cred.user);
      } else {
        setNotice(
          'Signed in, but your account email is not verified yet. Verify below to unlock full access.',
        );
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
        setError(
          `${providerName.charAt(0).toUpperCase() + providerName.slice(1)} sign-in is not yet enabled in Firebase Console. Expand the setup guide below to enable it.`,
        );
        setShowSetupGuide(true);
      } else if (code === 'auth/account-exists-with-different-credential') {
        setError(
          'An account already exists with this email under another sign-in provider. Sign in using your original provider.',
        );
      } else if (code !== 'auth/popup-closed-by-user') {
        setError(err instanceof Error ? err.message : 'Sign-in failed.');
      }
    } finally {
      setLoadingProvider(null);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoadingProvider('email');
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await sendEmailVerification(cred.user);
        setNotice(
          'Account created! A verification link has been sent to your email. Click the link, then refresh your verification status.',
        );
      } else {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (cred.user.emailVerified) {
          await ensureUserProfileDocs(cred.user);
        } else {
          setNotice('Please verify your email address before creating API keys.');
        }
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setError(
          'Email/Password sign-in is not enabled yet in Firebase Console. Expand the setup guide below.',
        );
        setShowSetupGuide(true);
      } else {
        setError(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setLoadingProvider(null);
    }
  };

  const handleSendVerification = async () => {
    if (!user) return;
    setError('');
    setNotice('');
    try {
      await sendEmailVerification(user);
      setNotice(`Verification link sent to ${user.email}. Check your inbox and click Refresh.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send verification email.');
    }
  };

  const handleRefreshVerification = async () => {
    if (!user) return;
    setError('');
    await user.reload();
    await user.getIdToken(true);
    if (auth.currentUser?.emailVerified) {
      await ensureUserProfileDocs(auth.currentUser);
      setNotice('Email verified! Your workspace is unlocked.');
    } else {
      setNotice('Email is still unverified. Click the link in your inbox, then try Refresh again.');
    }
  };

  if (user && !user.emailVerified) {
    return (
      <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-2xl p-5 space-y-3">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-amber-800 dark:text-amber-300 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-amber-950 dark:text-amber-100">
              Email Verification Required
            </h3>
            <p className="text-xs text-amber-900 dark:text-amber-200">
              Signed in as <span className="font-mono font-semibold">{user.email}</span>. Verify
              your email address before generating API keys or managing synced updates.
            </p>
          </div>
        </div>
        {error && <p className="text-xs text-red-700 dark:text-red-300 font-medium">{error}</p>}
        {notice && (
          <p className="text-xs text-emerald-900 dark:text-emerald-300 font-medium">{notice}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSendVerification}
            className="px-3.5 py-2 min-h-[44px] text-xs font-semibold bg-amber-900 text-white rounded-lg hover:bg-amber-950"
          >
            Send Verification Email
          </button>
          <button
            type="button"
            onClick={handleRefreshVerification}
            className="px-3.5 py-2 min-h-[44px] text-xs font-semibold bg-white dark:bg-slate-900 border border-amber-400 dark:border-amber-700 text-amber-950 dark:text-amber-200 rounded-lg hover:bg-amber-100 dark:hover:bg-slate-800"
          >
            I Verified — Refresh
          </button>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{title}</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{subtitle}</p>
      </div>

      {error && (
        <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-900 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {/* OAuth Providers Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          disabled={loadingProvider !== null}
          onClick={() => handlePopupLogin('google')}
          className="flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-slate-900 dark:bg-emerald-800 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50"
        >
          <span>{loadingProvider === 'google' ? 'Connecting...' : 'Google'}</span>
        </button>

        <button
          type="button"
          disabled={loadingProvider !== null}
          onClick={() => handlePopupLogin('github')}
          className="flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          <span>{loadingProvider === 'github' ? 'Connecting...' : 'GitHub'}</span>
        </button>

        <button
          type="button"
          disabled={loadingProvider !== null}
          onClick={() => handlePopupLogin('facebook')}
          className="flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          <span>{loadingProvider === 'facebook' ? 'Connecting...' : 'Facebook'}</span>
        </button>
      </div>

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
        <span className="shrink mx-3 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Or Email & Password
        </span>
        <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
      </div>

      {/* Email / Password Form */}
      <form onSubmit={handleEmailSubmit} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@organization.ke"
            aria-label="Email address"
            className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
          />
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min 6 chars)"
            aria-label="Password"
            className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="submit"
            disabled={loadingProvider !== null}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-emerald-800 text-white rounded-lg hover:bg-emerald-900 disabled:opacity-50"
          >
            <Mail className="w-4 h-4" />
            {loadingProvider === 'email'
              ? 'Signing in...'
              : mode === 'signin'
                ? 'Sign In with Email'
                : 'Create Account'}
          </button>

          <button
            type="button"
            onClick={() => setMode((m) => (m === 'signin' ? 'signup' : 'signin'))}
            className="text-xs font-medium text-emerald-800 dark:text-emerald-400 hover:underline py-2"
          >
            {mode === 'signin' ? 'Need an account? Register' : 'Already have an account? Sign in'}
          </button>
        </div>
      </form>

      {/* Firebase Console Auth Provider Setup Instructions */}
      <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
        <button
          type="button"
          onClick={() => setShowSetupGuide((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 py-1"
        >
          <span className="inline-flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-slate-400" />
            Sign-In Provider Configuration (GitHub, Facebook, Email/Password)
          </span>
          {showSetupGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showSetupGuide && (
          <div className="mt-3 p-3.5 bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-700 dark:text-slate-300 space-y-2">
            <p>
              Google Sign-In is configured automatically. To enable the additional sign-in methods in
              your Firebase project (<code className="font-mono">round-antler-dk4jk</code>):
            </p>
            <ol className="list-decimal list-inside space-y-1">
              <li>
                Open <strong>Firebase Console → Authentication → Sign-in method</strong>.
              </li>
              <li>
                Enable <strong>Email/Password</strong> for email sign-up and sign-in.
              </li>
              <li>
                Enable <strong>GitHub</strong> and paste your GitHub OAuth App Client ID & Secret
                (use the Firebase Auth callback URL shown in the Console).
              </li>
              <li>
                Enable <strong>Facebook</strong> and enter your Meta App ID & App Secret with the
                Firebase Auth OAuth redirect URI.
              </li>
            </ol>
          </div>
        )}
      </div>
    </div>
  );
};
