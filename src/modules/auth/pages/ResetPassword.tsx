// src/modules/auth/pages/ResetPassword.tsx
// Landing page for Supabase recovery / set-password email links
// (resetPasswordForEmail redirectTo). Supabase puts a recovery session in
// the URL hash; the client (detectSessionInUrl) picks it up, then the
// member sets their own password via supabase.auth.updateUser.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../../../services/supabase/client';
import { ShieldCheck, Lock, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';

type State = 'checking' | 'ready' | 'no-session' | 'saving' | 'done' | 'error';

export default function ResetPassword() {
  const [state, setState] = useState<State>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY' || session) setState((s) => (s === 'checking' ? 'ready' : s));
    });
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setState((s) => (s !== 'checking' ? s : data.session ? 'ready' : 'no-session'));
    });
    // Recovery hash may take a moment to be processed.
    const t = setTimeout(() => {
      if (mounted) setState((s) => (s === 'checking' ? 'no-session' : s));
    }, 4000);
    return () => { mounted = false; clearTimeout(t); listener.subscription.unsubscribe(); };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) { setErrorMessage('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'); return; }
    if (password !== confirm) { setErrorMessage('দুটি পাসওয়ার্ড মিলছে না।'); return; }
    setState('saving'); setErrorMessage('');
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setErrorMessage(
        error.message?.toLowerCase().includes('session')
          ? 'লিংকটির মেয়াদ শেষ হয়ে গেছে। Admin-কে আবার ইমেল পাঠাতে বলুন, অথবা Forgot Password ব্যবহার করুন।'
          : 'পাসওয়ার্ড সেট করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।',
      );
      setState('error');
      return;
    }
    setState('done');
    setTimeout(() => navigate('/login'), 2000);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[hsl(160,84%,19%)] flex items-center justify-center">
            <ShieldCheck className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">নতুন পাসওয়ার্ড সেট করুন</h1>
          <p className="text-sm text-slate-500">Al-Amin Somity — নিজের পাসওয়ার্ড নিজেই ঠিক করুন</p>
        </div>

        {state === 'checking' && (
          <p className="text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> লিংক যাচাই হচ্ছে…
          </p>
        )}

        {state === 'no-session' && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800 space-y-3">
            <p className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              এই লিংকটি কাজ করছে না বা মেয়াদ শেষ। ইমেলের লিংকটি আবার খুলুন,
              অথবা নিচে থেকে নতুন লিংক চান।
            </p>
            <Link to="/forgot-password" className="font-semibold underline">নতুন পাসওয়ার্ড লিংক চান</Link>
          </div>
        )}

        {state === 'done' && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 mx-auto text-[hsl(160,84%,19%)]" />
            <p className="text-sm font-semibold text-slate-700">পাসওয়ার্ড সেট হয়ে গেছে ✅</p>
            <p className="text-xs text-slate-500">এবার নতুন পাসওয়ার্ড দিয়ে login করুন…</p>
          </div>
        )}

        {(state === 'ready' || state === 'saving' || state === 'error') && (
          <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">নতুন পাসওয়ার্ড *</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required
                  className="w-full pl-10 pr-4 py-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(160,84%,19%)]/30" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">আবার পাসওয়ার্ড *</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required
                  className="w-full pl-10 pr-4 py-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(160,84%,19%)]/30" />
              </div>
            </div>
            {errorMessage && (
              <div className="rounded-lg bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-600">{errorMessage}</div>
            )}
            <button type="submit" disabled={state === 'saving'}
              className="w-full py-3 rounded-lg text-sm font-semibold bg-[hsl(160,84%,19%)] text-white disabled:opacity-50 flex items-center justify-center gap-2">
              {state === 'saving' ? <><Loader2 className="w-4 h-4 animate-spin" /> সেভ হচ্ছে…</> : 'পাসওয়ার্ড সেট করুন'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
