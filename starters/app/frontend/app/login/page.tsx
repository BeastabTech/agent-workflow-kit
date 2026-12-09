'use client';

import { ShieldCheck, Smartphone, Zap } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LogoMark } from '@/components/layout/sidebar';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { ErrorText, Field, Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api-client';

const points = [
  { icon: ShieldCheck, text: 'Sessions you can see and sign out of, on every device' },
  { icon: Zap, text: 'Fast: one request checks who you are' },
  { icon: Smartphone, text: 'Works the same on your phone' },
];

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Already signed in (for example the page was opened in a second tab): skip the form.
  useEffect(() => {
    if (!loading && user) router.replace('/dashboard');
  }, [user, loading, router]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email, password); // on success the provider moves to /dashboard
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="relative hidden overflow-hidden bg-gradient-to-br from-accent via-accent-strong to-info p-12 text-accent-ink lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="rounded-xl ring-2 ring-accent-ink/30">
            <LogoMark />
          </span>
          <span className="text-lg font-bold">__APP_NAME__</span>
        </div>
        <div>
          <h2 className="font-display text-6xl leading-none tracking-wide">Everything in one place.</h2>
          <ul className="mt-8 space-y-4">
            {points.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm opacity-90">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-ink/15">
                  <Icon size={17} aria-hidden />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs opacity-70">© {new Date().getFullYear()} __APP_NAME__</p>
      </section>

      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <LogoMark />
            <span className="text-lg font-bold text-ink">__APP_NAME__</span>
          </div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">Welcome back</p>
          <h1 className="mt-1 font-display text-5xl tracking-wide text-ink">Sign in</h1>
          <p className="mt-2 text-sm text-muted">Use the email and password of your account.</p>

          <form onSubmit={onSubmit} className="mt-8 space-y-4">
            <Field id="email" label="Email">
              <Input id="email" type="email" inputMode="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </Field>
            <Field id="password" label="Password">
              <div className="relative">
                <Input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="pr-16" />
                <button type="button" onClick={() => setShowPassword((s) => !s)} aria-pressed={showPassword} className="absolute inset-y-0 right-1 my-auto h-9 rounded-lg px-3 text-xs font-semibold text-muted hover:text-ink">
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </Field>
            <ErrorText>{error}</ErrorText>
            <Button type="submit" busy={busy} className="w-full">
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
        </div>
      </section>
    </main>
  );
}
