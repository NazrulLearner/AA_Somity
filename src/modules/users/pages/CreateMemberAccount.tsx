// src/modules/users/pages/CreateMemberAccount.tsx
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../app/providers/AuthProvider';
import { supabase, createSecondaryClient } from '../../../services/supabase/client';
import { memberService } from '../../members/services/memberService';
import { ShieldCheck, Mail, Lock, ArrowLeft, CheckCircle2, Loader2, UserCircle, AlertCircle, Copy, RefreshCw, KeyRound } from 'lucide-react';

interface Member {
  id: string;
  memberId: string;
  fullName: string;
  phone: string;
  email?: string;
}


type CreateState = 'idle' | 'loading' | 'sent' | 'error';
type Mode = 'temp' | 'email';

const generateTempPassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const arr = new Uint32Array(10);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
};

export default function CreateMemberAccount() {
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [state, setState] = useState<CreateState>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('temp');
  const [tempPassword, setTempPassword] = useState(() => generateTempPassword());
  const [createdTempPassword, setCreatedTempPassword] = useState('');
  const [copied, setCopied] = useState(false);

  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    loadMembersWithoutLogin();
  }, []);

  // Root cause fix: getAllMembers() maps docs with `id: memberSnap.id`,
  // preserving the real document ID. getAllMembersRaw() drops ids via
  // `docs.map(d => d.data())` — every item would get id=undefined.
  const loadMembersWithoutLogin = async () => {
    try {
      setLoadError(null);
      const allMembers = await memberService.getAllMembers();
      const eligible = allMembers
        .filter((m: any) => !m.uid)
        .map((m: any) => ({
          id: m.id,
          memberId: m.memberId,
          fullName: m.fullName,
          phone: m.phone,
          email: m.email,
        }));
      setMembers(eligible);
    } catch (err: unknown) {
      console.error('Error loading members:', err);
      setLoadError('সদস্য লোড করত্ে সমস্যা হচ্ছে। পাতা রিফ্রেশ করুন।');
    }
  };

  const filteredMembers = members.filter(
    (m) =>
      m.memberId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (m.email && m.email.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (m.phone && m.phone.includes(searchTerm))
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember || state === 'loading') return;

    const email = (loginEmail.trim() || selectedMember.email?.trim() || '').toLowerCase();
    if (!email || !email.includes('@')) {
      setErrorMessage('সঠিক ইমেল ঠিকানা দিতে হবে');
      setState('error');
      return;
    }

    setState('loading');
    setErrorMessage('');

    try {
      // 1) Duplicate guard: an account with this email must not be created
      //    twice, and a member who already has a login is not eligible
      //    (list already filters those out; re-check to be safe).
      const { data: existingUser } = await supabase
        .from('users').select('id, email').eq('email', email).maybeSingle();
      if (existingUser) {
        setErrorMessage('এই ইমেল দিয়ে আগেই অ্যাকাউন্ট আছে। অন্য ইমেল দিন, অথবা সদস্যকে Forgot Password দিয়ে পাসওয়ার্ড সেট করতে বলুন।');
        setState('error');
        return;
      }
      const { data: memberRow } = await supabase
        .from('members').select('id, user_id, email').eq('id', selectedMember.id).single();
      if (!memberRow) throw new Error('member-not-found');
      if (memberRow.user_id) {
        setErrorMessage('এই সদস্যের আগেই login অ্যাকাউন্ট আছে।');
        setState('error');
        return;
      }

      // 2) Create the auth account WITHOUT hijacking the admin session:
      //    signUp on the main client would replace the admin's session
      //    with the new member's. A throwaway client (no persistence)
      //    keeps the admin logged in. The handle_new_user() trigger
      //    creates the public.users row (role='member') automatically.
      //    NOTE: a true admin "invite user" API needs the service-role
      //    key (Edge Function) — never in the browser. This signUp +
      //    set-password-email flow is the free-tier client-side path.
      if (mode === 'temp' && tempPassword.trim().length < 6) {
        setErrorMessage('অস্থায়ী পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
        setState('error');
        return;
      }
      const anonClient = createSecondaryClient();
      const randomPw = mode === 'temp' ? tempPassword.trim() : crypto.randomUUID() + crypto.randomUUID();
      const { data: authData, error: authError } = await anonClient.auth.signUp({
        email,
        password: randomPw,
        options: { data: { full_name: selectedMember.fullName } },
      });
      if (authError) throw authError;
      // Supabase obfuscates duplicate signups: user returned with no identities.
      if (!authData.user || (authData.user.identities && authData.user.identities.length === 0)) {
        setErrorMessage('এই ইমেল দিয়ে আগেই অ্যাকাউন্ট আছে। সদস্যকে Forgot Password দিয়ে পাসওয়ার্ড সেট করতে বলুন।');
        setState('error');
        return;
      }
      const uid = authData.user.id;

      // 3) Ensure public.users row exists (trigger normally did it; admin
      //    insert is RLS-allowed as a fallback). Ignore duplicate errors.
      const { error: userError } = await supabase.from('users').insert({
        id: uid, email, role: 'member',
      });
      if (userError && userError.code !== '23505') throw userError;

      // 4) Link member -> login account (and remember the login email).
      const { error: linkError } = await supabase
        .from('members')
        .update({ user_id: uid, email: memberRow.email || email, updated_at: new Date().toISOString() })
        .eq('id', selectedMember.id);
      if (linkError) throw linkError;

      // 5a) Temp-password mode (default): NO email is sent, so the tiny
      //     free-tier email quota / 429 limit is avoided entirely. This
      //     requires "Confirm email" OFF in Supabase Auth settings,
      //     otherwise signUp tries to send a confirmation email (429)
      //     and the account stays unconfirmed (no session returned).
      if (mode === 'temp') {
        if (!authData.session) {
          setErrorMessage('অ্যাকাউন্ট তৈরি হয়েছে, কিন্তু Supabase-এ "Confirm email" চালু থাকায় ইমেল confirm ছাড়া login হবে না। Supabase Dashboard → Authentication → Providers → Email → "Confirm email" বন্ধ (OFF) করুন, তারপর সদস্যকে এই অস্থায়ী পাসওয়ার্ড দিন।');
          setCreatedTempPassword(randomPw);
          setState('error');
          loadMembersWithoutLogin();
          return;
        }
        setCreatedTempPassword(randomPw);
        setState('sent');
        loadMembersWithoutLogin();
        return;
      }

      // 5b) Email mode: send ONE set-password email. Member clicks the
      //     link, lands on /reset-password, sets password, then logs in.
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (resetError) {
        // Account + link are done; only the email is rate-limited (429).
        // Do NOT retry in a loop — that makes the limit worse.
        const status = (resetError as any).status;
        setErrorMessage(
          status === 429
            ? 'অ্যাকাউন্ট তৈরি ও link হয়ে গেছে ✅ কিন্তু ইমেল পাঠানো এখন rate-limit-এ আটকেছে (429)। কিছুক্ষণ (প্রায় ১ ঘণ্টা) পর সদস্যকে Login পেজের "Forgot Password" দিয়ে নিজে লিংক চাইতে বলুন — বারবার চেষ্টা করলে limit বাড়বে।'
            : 'অ্যাকাউন্ট তৈরি হয়েছে, কিন্তু ইমেল পাঠাতে সমস্যা হয়েছে। সদস্যকে Forgot Password দিয়ে লিংক চাইতে বলুন।',
        );
        setState('error');
        loadMembersWithoutLogin();
        return;
      }

      setState('sent');
      loadMembersWithoutLogin();
    } catch (err: any) {
      console.error('CreateMemberAccount error:', err);
      let msg = 'অ্যাকাউন্ট তৈরি করতে সমস্যা। আবার চেষ্টা করুন।';
      if (err.message?.includes('already registered') || err.message?.includes('already been registered'))
        msg = 'এই ইমেল দিয়ে আগেই অ্যাকাউন্ট আছে।';
      else if ((err as any).status === 429)
        msg = 'ইমেল পাঠানোর সীমা শেষ (429 rate limit)। Supabase free tier-এ ইমেল কোটা খুব কম। উপরে "অস্থায়ী পাসওয়ার্ড" মোড ব্যবহার করুন — তাতে কোনো ইমেল লাগবে না। (আগে Supabase-এ Confirm email বন্ধ করে নিন।)';
      else if (err.message === 'member-not-found')
        msg = 'সদস্য খুঁজে পাওয়া যায়নি। পাতা refresh করে আবার চেষ্টা করুন।';
      setErrorMessage(msg);
      setState('error');
    }
  };

  const handleResetSearch = () => {
    setSelectedMember(null);
    setSearchTerm('');
    setLoginEmail('');
    setState('idle');
    setErrorMessage('');
    setCreatedTempPassword('');
    setTempPassword(generateTempPassword());
  };

  const copyText = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* manual copy */ }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">

      {/* Top bar */}
      <div className="bg-white border-b border-slate-100 px-4 py-3 flex items-center gap-3">
        <button
          onClick={() => navigate('/users')}
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-[hsl(160,84%,19%)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          ফিরে যান
        </button>
        <div className="h-5 w-px bg-slate-200" />
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[hsl(160,84%,19%)] flex items-center justify-center">
            <ShieldCheck className="w-4 h-4 text-white" />
          </div>
          <span className="text-sm font-semibold text-slate-700">Al-Amin Somity</span>
        </div>
      </div>

      {/* Main content — centered single column */}
      <div className="flex-1 flex items-start justify-center py-8 px-4">
        <div className="w-full max-w-lg space-y-5">

          {/* Page header */}
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              নতুন লগইন অ্যাকাউন্ট তৈরি
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              সদস্য নির্বাচন করুন এবং তাদের জন্য লগইন অ্যাকাউন্ট তৈরি করুন
            </p>
          </div>

          {state === 'sent' ? (
            /* ── Success State ── */
            <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-6 space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-[hsl(160,84%,19%)]/10 flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7 text-[hsl(160,84%,19%)]" />
              </div>
              <div className="text-center space-y-2">
                <p className="text-sm font-semibold text-slate-700">
                  {selectedMember?.fullName} —{' '}
                  <span className="text-[hsl(160,84%,19%)]">{selectedMember?.memberId}</span>
                </p>
                {createdTempPassword ? (
                  <div className="text-left space-y-2">
                    <p className="text-xs text-slate-500 leading-relaxed">
                      লগইন অ্যাকাউন্ট তৈরি ও সদস্যের সঙ্গে link হয়েছে। নিচের অস্থায়ী পাসওয়ার্ডটা সদস্যকে নিজে দিন (WhatsApp / সামনাসামনি)। সদস্য এই পাসওয়ার্ড দিয়ে login করে Settings → Account থেকে নিজের পাসওয়ার্ড বদলে নেবেন।
                    </p>
                    <div className="flex items-center gap-2 bg-white border border-emerald-200 rounded-lg px-3 py-2">
                      <KeyRound className="w-4 h-4 text-emerald-600" />
                      <code className="text-sm font-bold tracking-wide flex-1">{createdTempPassword}</code>
                      <button type="button" onClick={() => copyText(`আসসালামু আলাইকুম, আপনার সমিতি অ্যাপের login: Email: ${loginEmail}  অস্থায়ী পাসওয়ার্ড: ${createdTempPassword}  Login করে Settings থেকে পাসওয়ার্ড বদলে নেবেন।`)} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <Copy className="w-3.5 h-3.5" /> {copied ? 'কপি হয়েছে' : 'WhatsApp বার্তা কপি'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    লগইন অ্যাকাউন্ট তৈরি ও সদস্যের সঙ্গে link হয়েছে।{' '}
                    <span className="font-medium">{loginEmail}</span> ঠিকানায় পাসওয়ার্ড সেট করার লিংক পাঠানো হয়েছে। লিংকে click করে সদস্য নিজের পাসওয়ার্ড সেট করে login করবেন।
                    সদস্যকে তাদের ইনবক্স চেক করতে বলুন।
                  </p>
                )}
              </div>
              <button
                onClick={handleResetSearch}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-lg text-sm font-semibold bg-[hsl(160,84%,19%)] text-white hover:bg-[hsl(160,84%,16%)] transition-colors shadow-md shadow-green-900/20"
              >
                <UserCircle className="w-4 h-4" />
                নতুন অ্যাকাউন্ট তৈরি করুন
              </button>
            </div>
          ) : (
            /* ── Form State ── */
            <form onSubmit={handleCreate} className="space-y-4">

              {/* Member search & selection */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                  সদস্য নির্বাচন করুন
                  <span className="text-red-400 ml-0.5">*</span>
                </label>
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="মেম্বার আইডি, নাম বা ফোন নম্বর লিখুন…"
                  disabled={state === 'loading'}
                  className="w-full px-4 py-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[hsl(160,84%,19%)]/30 focus:border-[hsl(160,84%,19%)] transition-all disabled:opacity-50"
                />
                {filteredMembers.length > 0 ? (
                  <div className="mt-1 bg-white rounded-lg border border-slate-200 shadow-lg shadow-slate-200/50 overflow-hidden max-h-48 overflow-y-auto">
                    {filteredMembers.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSelectedMember(m);
                          setSearchTerm('');
                          setLoginEmail(m.email || '');
                        }}
                        disabled={state === 'loading'}
                        className={`w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-emerald-50 transition-colors border-b last:border-b-0 ${
                          selectedMember?.id === m.id ? 'bg-emerald-50' : ''
                        }`}
                      >
                        <UserCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-800 truncate">{m.memberId}</p>
                          <p className="text-xs text-slate-500 truncate">{m.fullName}{m.phone ? ` · ${m.phone}` : ''}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : searchTerm ? (
                  <p className="mt-2 text-xs text-slate-400">
                    "{searchTerm}" — কোনো সদস্য পাওয়া যায়নি
                  </p>
                ) : loadError ? (
                  <div className="mt-2 rounded-lg bg-red-50 border border-red-100 px-4 py-3 text-xs text-red-600">
                    {loadError}
                  </div>
                ) : (
                  <div className="mt-2 flex items-center gap-2 text-xs text-slate-400">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    সদস্য লোড হচ্ছে…
                  </div>
                )}
              </div>

              {/* Selected member info */}
              {selectedMember && (
                <div className="rounded-lg border border-emerald-100 bg-emerald-50/50 p-4 space-y-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[hsl(160,84%,19%)]" />
                    <span className="text-sm font-semibold text-slate-700">নির্বাচিত সদস্য</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs pl-6">
                    <p className="text-slate-600"><span className="font-medium text-slate-700">আইডি:</span> {selectedMember.memberId}</p>
                    <p className="text-slate-600"><span className="font-medium text-slate-700">নাম:</span> {selectedMember.fullName}</p>
                    <p className="text-slate-600 col-span-2"><span className="font-medium text-slate-700">ফোন:</span> {selectedMember.phone || '—'}</p>
                  </div>
                </div>
              )}

              {/* Mode selector */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">অ্যাকাউন্ট দেওয়ার উপায়</label>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setMode('temp')} className={`py-2.5 rounded-lg text-sm font-semibold border ${mode === 'temp' ? 'bg-[hsl(160,84%,19%)] text-white border-transparent' : 'bg-white text-slate-600 border-slate-200'}`}>অস্থায়ী পাসওয়ার্ড (সুপারিশ)</button>
                  <button type="button" onClick={() => setMode('email')} className={`py-2.5 rounded-lg text-sm font-semibold border ${mode === 'email' ? 'bg-[hsl(160,84%,19%)] text-white border-transparent' : 'bg-white text-slate-600 border-slate-200'}`}>ইমেলে লিংক</button>
                </div>
                {mode === 'temp' ? (
                  <div className="mt-2 rounded-lg bg-amber-50 border border-amber-100 px-4 py-3 text-xs text-amber-700 leading-relaxed">
                    একবারের সেটআপ: Supabase Dashboard → <b>Authentication → Providers → Email → "Confirm email" বন্ধ (OFF)</b> করে রাখুন। তাহলে কোনো ইমেল যাবে না, 429 rate-limit-ও আসবে না। অস্থায়ী পাসওয়ার্ড আপনি নিজে সদস্যকে দেবেন।
                  </div>
                ) : (
                  <div className="mt-2 rounded-lg bg-slate-50 border border-slate-100 px-4 py-3 text-xs text-slate-500 leading-relaxed">
                    সদস্যের ইমেলে পাসওয়ার্ড সেট করার লিংক যাবে। সতর্কতা: Supabase free tier-এ ইমেল কোটা খুব কম, বেশি চেষ্টায় 429 error আসতে পারে।
                  </div>
                )}
              </div>

              {mode === 'temp' && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">অস্থায়ী পাসওয়ার্ড<span className="text-red-400 ml-0.5">*</span></label>
                  <div className="flex gap-2">
                    <input type="text" value={tempPassword} onChange={(e) => setTempPassword(e.target.value)} disabled={state === 'loading'} className="flex-1 px-4 py-3 rounded-lg border border-slate-200 bg-white text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-[hsl(160,84%,19%)]/30 disabled:opacity-50" />
                    <button type="button" onClick={() => setTempPassword(generateTempPassword())} className="inline-flex items-center gap-1 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600"><RefreshCw className="w-3.5 h-3.5" /> নতুন বানান</button>
                    <button type="button" onClick={() => copyText(tempPassword)} className="inline-flex items-center gap-1 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600"><Copy className="w-3.5 h-3.5" /> {copied ? 'কপি হয়েছে' : 'কপি'}</button>
                  </div>
                </div>
              )}

              {/* Login Email */}
              <div>
                <label htmlFor="login-email" className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                  লগইন ইমেল
                  <span className="text-red-400 ml-0.5">*</span>
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  <input
                    id="login-email"
                    type="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder={selectedMember?.email || 'your@email.com'}
                    disabled={state === 'loading'}
                    required
                    className="w-full pl-10 pr-4 py-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[hsl(160,84%,19%)]/30 focus:border-[hsl(160,84%,19%)] disabled:opacity-50 transition-all"
                  />
                </div>
              </div>

              {/* Error */}
              {state === 'error' && errorMessage && (
                <div className="rounded-lg bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-600 flex items-start gap-2">
                  <svg className="w-4 h-4 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  {errorMessage}
                </div>
              )}

              {/* Info note */}
              <div className="rounded-lg bg-slate-50 border border-slate-100 p-4 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">কী হবে?</p>
                <ul className="text-xs text-slate-600 space-y-1.5 list-disc list-inside">
                  <li>সদস্যের মেম্বার প্রোফাইলের সাথে এই লগইন অ্যাকাউন্ট যুক্ত হবে</li>
{mode === 'temp' ? (<>
                  <li>কোনো ইমেল যাবে না — অস্থায়ী পাসওয়ার্ড আপনি সদস্যকে নিজে দেবেন</li>
                  <li>সদস্য login করে Settings → Account থেকে পাসওয়ার্ড বদলে নেবেন</li>
                  </>) : (<>
                  <li>সদস্যের ইমেলে পাসওয়ার্ড সেট করার লিংক যাবে (সমিতির পক্ষ থেকে)</li>
                  <li>সদস্য নিজেই স্থায়ী পাসওয়ার্ড সেট করবেন</li>
                  </>)}
                </ul>
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={state === 'loading' || !selectedMember}
                className={[
                  'w-full flex items-center justify-center gap-2 py-3 rounded-lg text-sm font-semibold transition-all duration-200',
                  'bg-[hsl(160,84%,19%)] text-white',
                  'hover:bg-[hsl(160,84%,16%)] hover:shadow-lg hover:shadow-green-900/20',
                  'disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:shadow-none',
                ].join(' ')}
              >
                {state === 'loading' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    তৈরি হচ্ছে…
                  </>
                ) : (
                  'অ্যাকাউন্ট তৈরি করুন'
                )}
              </button>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => navigate('/users')}
                  className="text-xs font-medium text-slate-400 hover:text-[hsl(160,84%,19%)] transition-colors underline-offset-4 hover:underline"
                >
                  ← ব্যবহারকারী তালিকায় ফিরে যান
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
