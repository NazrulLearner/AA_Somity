// src/modules/auth/pages/TempSignup.tsx
// ⚠️ TEMPORARY PAGE — bootstrap/dev only. Remove before production (owner decision pending).
//
// RLS note: self-signup is the ONLY client-side account-creation path that works under
// RLS. The `handle_new_user()` trigger (SECURITY DEFINER) auto-creates the user's own
// `public.users` row with role='member'. Self-escalation to admin is BLOCKED by
// `users_update_own` (anti self-escalation policy), so promotion to admin must be
// done out-of-band via Supabase Dashboard SQL.
import React, { useState } from 'react';
import { useAuth } from '../../../app/providers/AuthProvider';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../../../services/supabase/client';
import { Eye, EyeOff, Loader2, ShieldCheck, Mail, Lock, Copy, Check, AlertTriangle } from 'lucide-react';

const FIELD =
  'w-full px-4 py-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[hsl(160,84%,19%)]/30 focus:border-[hsl(160,84%,19%)] disabled:opacity-50 transition-all';

const TempSignup: React.FC = () => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // 'need-email' = email confirmation is ON in Supabase (no session returned yet)
  const [result, setResult] = useState<'none' | 'done' | 'need-email'>('none');
  const [copied, setCopied] = useState(false);
  const navigate = useNavigate();
  const { user } = useAuth();

  // Already logged in -> send to the right dashboard
  React.useEffect(() => {
    if (user) {
      navigate('/welcome', { replace: true });
    }
  }, [user, navigate]);

  const promoteSql = `-- Promote this user to admin (run in Supabase Dashboard > SQL Editor)
UPDATE public.users
SET role = 'admin'
WHERE email = '${email || 'new-user@example.com'}';`;

  const copySql = async () => {
    try {
      await navigator.clipboard.writeText(promoteSql);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('Copy করতে সমস্যা হয়েছে — নিচের box te select kore manually copy korun');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email.trim() || !password || !confirmPassword) {
      setError('Email, password এবং confirm password দিতে হবে');
      return;
    }
    if (password.length < 6) {
      setError('Password কমপক্ষে ৬টি অক্ষরের হতে হবে');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password দুটি মিলছে না');
      return;
    }

    setLoading(true);
    try {
      const { data, error: authError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: fullName.trim() ? { full_name: fullName.trim() } : undefined,
        },
      });

      if (authError) {
        const msg = authError.message ?? '';
        if (msg.includes('already been registered') || msg.includes('User already registered')) {
          setError('এই email পূর্বেই register করা আছে — Login করে দিন');
        } else {
          setError(msg || 'Signup করতে সমস্যা হয়েছে');
        }
        return;
      }

      // Email confirmation OFF in Supabase -> session returned immediately,
      // handle_new_user() trigger already created the users row (role='member').
      if (data.session && data.user) {
        setResult('done');
      } else {
        // Email confirmation ON -> user must click the confirmation link first
        setResult('need-email');
      }
    } catch (err) {
      console.error('Signup error:', err);
      setError('Signup করতে সমস্যা হয়েছে');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md">

        {/* Temporary banner */}
        <div className="mb-4 rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-amber-700 leading-relaxed">
            <span className="font-semibold">TEMPORARY PAGE (dev/bootstrap only)</span> — production আগে
            এই page টা remove হবে। Account সবসময় <span className="font-medium">member role</span> দিয়ে
            তৈরি হবে; admin বানাতে নিচের SQL Dashboard e chalu korte hobe.
          </p>
        </div>

        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-[hsl(160,84%,19%)] flex items-center justify-center">
            <ShieldCheck className="w-6 h-6 text-white" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">নতুন অ্যাকাউন্ট (Temp Signup)</h2>
            <p className="text-xs text-slate-400">Al-Amin Somity — Member Account Setup</p>
          </div>
        </div>

        {result === 'none' && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Full name (optional) */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                পূর্ণ নাম <span className="text-slate-400 normal-case">(ঐচ্ছিক)</span>
              </label>
              <input type="text" value={fullName} onChange={e => setFullName(e.target.value)}
                className={FIELD} placeholder="যেমন: মোঃ জন ক" />
            </div>

            {/* Email */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                ইমেইল <span className="text-red-400">*</span>
              </label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                className={FIELD} placeholder="admin@somity.com" required />
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                পাসওয়ার্ড <span className="text-red-400">*</span>
              </label>
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} value={password}
                  onChange={e => setPassword(e.target.value)}
                  className={`${FIELD} pr-10`} placeholder="কমপক্ষে ৬ অক্ষর" required />
                <button type="button" tabIndex={-1}
                  onClick={() => setShowPassword(p => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5">
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm password */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                পাসওয়ার্ড নিশ্চিত করুন <span className="text-red-400">*</span>
              </label>
              <input type="password" value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                className={FIELD} placeholder="আবার লিখুন" required />
            </div>

            {error && (
              <div className="rounded-lg bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-600">
                {error}
              </div>
            )}

            <button type="submit" disabled={loading}
              className={[
                'w-full flex items-center justify-center gap-2 py-3 rounded-lg text-sm font-semibold transition-all duration-200',
                'bg-[hsl(160,84%,19%)] text-white hover:bg-[hsl(160,84%,16%)] hover:shadow-lg hover:shadow-green-900/20',
                'disabled:opacity-50 disabled:cursor-not-allowed',
              ].join(' ')}>
              {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> তৈরি হচ্ছে…</> : 'অ্যাকাউন্ট তৈরি করুন'}
            </button>

            <div className="text-center">
              <Link to="/login" className="text-xs font-medium text-slate-400 hover:text-[hsl(160,84%,19%)] transition-colors">
                আগে থেকেই অ্যাকাউন্ট আছে? Login করুন
              </Link>
            </div>
          </form>
        )}

        {result === 'need-email' && (
          <div className="rounded-xl bg-blue-50 border border-blue-100 p-5 space-y-3">
            <p className="text-sm text-blue-800 flex items-start gap-2">
              <Mail className="w-4 h-4 flex-shrink-0 mt-0.5" />
              অ্যাকাউন্ট তৈরি হয়েছে। <span className="font-medium">{email}</span> address e
              confirmation mail পাঠানো হয়েছে — mail er link e click kore confirm korun, er por Login korun.
            </p>
            <button onClick={() => setResult('none')}
              className="text-xs font-medium text-blue-700 hover:underline">← আবার signup করুন</button>
            <Link to="/login" className="block text-xs font-medium text-blue-700 hover:underline text-center">
              Login পেজে যান →
            </Link>
          </div>
        )}

        {result === 'done' && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-5 space-y-4">
            <p className="text-sm text-emerald-800 flex items-start gap-2">
              <Check className="w-4 h-4 flex-shrink-0 mt-0.5" />
              অ্যাকাউন্ট তৈরি হয়েছে (<span className="font-medium">member role</span>)। এখন Login করে dashboard e
              যান।
            </p>

            {/* Admin promotion SQL */}
            <div>
              <p className="text-xs font-semibold text-slate-500 mb-2 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                Admin বানাতে (Supabase Dashboard &gt; SQL Editor e chalu korun):
              </p>
              <div className="relative">
                <pre className="bg-slate-900 text-emerald-300 text-[11px] leading-relaxed p-4 rounded-lg overflow-x-auto">
                  {promoteSql}
                </pre>
                <button type="button" onClick={copySql}
                  className="absolute top-2 right-2 p-1.5 rounded-md bg-slate-700 text-slate-200 hover:bg-slate-600 transition-colors">
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <Link to="/login"
              className="block w-full py-3 rounded-lg text-sm font-semibold bg-[hsl(160,84%,19%)] text-white hover:bg-[hsl(160,84%,16%)] transition-colors text-center">
              এখন Login করুন
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};

export default TempSignup;
