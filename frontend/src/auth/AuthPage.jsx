import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { BrandMark } from '../components/Icons.jsx';
import { FormField } from '../components/ui';
import { useAuth } from './AuthContext.jsx';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Same rules as the server, so people see the problem before sending the form.
function validate(isLogin, { name, email, password }) {
  const errors = {};
  if (!isLogin && (name.trim().length < 2 || name.trim().length > 80)) {
    errors.name = 'Enter your full name (2 to 80 characters).';
  }
  if (!EMAIL_PATTERN.test(email.trim())) {
    errors.email = 'Enter a valid email address, like name@example.com.';
  }
  if (isLogin) {
    if (!password) errors.password = 'Enter your password.';
  } else if (password.length < 8 || password.length > 128 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = 'Use 8 or more characters with at least one letter and one number.';
  }
  return errors;
}

export default function AuthPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(null);

  const isLogin = mode === 'login';

  // Development only: the server offers the seeded demo accounts so we can fill the form with one click.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    api('/auth/demo-accounts').then(setDemo).catch(() => setDemo(null));
  }, []);

  function switchMode(next) {
    setMode(next);
    setError('');
    setErrors({});
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    const found = validate(isLogin, { name, email, password });
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      if (isLogin) await login(email.trim(), password);
      else await register(name.trim(), email.trim(), password);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <section className="auth-brand">
        <BrandMark size={52} />
        <h1>Task &amp; Project Management</h1>
        <p>Create and assign tasks, follow progress, and keep your whole team in the loop.</p>
      </section>

      <section className="auth-panel">
        <form className="auth-card" onSubmit={submit} noValidate>
          <h2>{isLogin ? 'Sign in' : 'Create your account'}</h2>
          <p className="auth-sub">
            {isLogin ? 'Welcome back. Enter your details to continue.' : 'Use your work email. A project manager can then add you to a project.'}
          </p>

          {!isLogin && (
            <FormField label="Full name" error={errors.name}>
              {(field) => <input {...field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />}
            </FormField>
          )}

          <FormField label="Email" error={errors.email}>
            {(field) => (
              <input {...field} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
            )}
          </FormField>

          <FormField label="Password" error={errors.password} hint={!isLogin && !errors.password ? 'At least 8 characters, with a letter and a number.' : undefined}>
            {(field) => (
              <div className="password-row">
                <input
                  {...field}
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                />
                <button type="button" className="show-password" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            )}
          </FormField>

          {error && <p className="auth-error" role="alert">{error}</p>}

          <button type="submit" className="auth-submit" disabled={busy}>
            {busy ? 'Please wait\u2026' : isLogin ? 'Sign in' : 'Create account'}
          </button>

          <p className="auth-switch">
            {isLogin ? 'No account yet?' : 'Already have an account?'}{' '}
            <button type="button" onClick={() => switchMode(isLogin ? 'register' : 'login')}>
              {isLogin ? 'Create one' : 'Sign in'}
            </button>
          </p>
        </form>

        {import.meta.env.DEV && isLogin && demo && (
          <div className="demo-box">
            <p>Beta demo accounts (shown in development only). Click one to fill the form.</p>
            <div className="demo-list">
              {demo.accounts.map((a) => (
                <button
                  type="button"
                  key={a.email}
                  onClick={() => { setEmail(a.email); setPassword(demo.password); setError(''); setErrors({}); }}
                >
                  {a.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
