// src/modules/users/pages/CreateMemberAccount.tsx
// Admin assigns a password and creates a member's login account.
// No email is sent (Supabase free-tier email quota / 429 avoided);
// the admin hands the password to the member, who changes it after login.
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, signUpMemberAccount } from '../../../services/supabase/client';
import { useAuth } from '../../../app/providers/AuthProvider';
import {
  ASSIGNABLE_ROLES, ROLE_LABELS_BN, isAssignableRole, roleLabelBn,
  type AssignableRole,
} from '../../../constants/roles';
import {
  ArrowLeft, CheckCircle2, Loader2, UserCircle, Copy, RefreshCw,
  KeyRound, Search, Mail, X,
} from 'lucide-react';

interface Member {
  id: string;
  memberId: string;
  fullName: string;
  phone: string;
  email?: string;
  /** Role chosen at add-member time (members.intended_role), if saved. */
  intendedRole?: AssignableRole;
}

type CreateState = 'idle' | 'loading' | 'done' | 'error';

const GREEN = 'hsl(160,84%,19%)';

const generatePassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const arr = new Uint32Array(10);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
};

const inputCls =
  'w-full min-h-[48px] px-4 rounded-xl border border-slate-200 bg-white text-base text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[hsl(160,84%,19%)]/30 focus:border-[hsl(160,84%,19%)] disabled:opacity-50 transition-all';
const labelCls = 'block text-sm font-semibold text-slate-700 mb-1.5';

export default function CreateMemberAccount() {
  const [members, setMembers] = useState<Member[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [password, setPassword] = useState(() => generatePassword());
  const [state, setState] = useState<CreateState>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [createdPassword, setCreatedPassword] = useState('');
  const [copied, setCopied] = useState<'pw' | 'msg' | null>(null);
  const navigate = useNavigate();
  const { userData, loading: authLoading } = useAuth();
  const myRole = userData?.role;
  const isAdmin = myRole === 'admin' || myRole === 'super_admin';
  const [role, setRole] = useState<AssignableRole>('member');
  const [createdRole, setCreatedRole] = useState<AssignableRole>('member');

  useEffect(() => { loadMembersWithoutAccount(); }, []);

  // Only members WITHOUT a login account (user_id IS NULL) are listed.
  const loadMembersWithoutAccount = async () => {
    setLoadingMembers(true);
    const { data, error } = await supabase
      .from('members')
      .select('*')
      .is('user_id', null)
      .order('member_number', { ascending: true });
    setLoadingMembers(false);
    if (error) {
      console.error('Error loading members:', error);
      setErrorMessage('সদস্য লোড করতে সমস্যা হচ্ছে। পেজটি রিফ্রেশ করুন।');
      return;
    }
    setMembers((data || []).map((m: any) => ({
      id: m.id,
      memberId: m.member_number,
      fullName: [m.first_name, m.middle_name, m.last_name].filter(Boolean).join(' ') || m.name || '',
      phone: m.phone || '',
      email: m.email || '',
      intendedRole: isAssignableRole(m.intended_role) ? m.intended_role : undefined,
    })));
  };

  const filteredMembers = members.filter((m) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      m.memberId.toLowerCase().includes(q) ||
      m.fullName.toLowerCase().includes(q) ||
      (m.email || '').toLowerCase().includes(q) ||
      m.phone.includes(q)
    );
  });

  const copyText = async (text: string, which: 'pw' | 'msg') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 1500);
    } catch { /* manual copy */ }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember || state === 'loading') return;

    const email = (loginEmail.trim() || selectedMember.email?.trim() || '').toLowerCase();
    if (!email.includes('@')) {
      setErrorMessage('সঠিক ইমেল ঠিকানা দিন।');
      setState('error');
      return;
    }
    if (password.trim().length < 6) {
      setErrorMessage('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      setState('error');
      return;
    }

    setState('loading');
    setErrorMessage('');

    try {
      // Security: verify caller's role fresh from DB (UI state is not
      // trusted). RLS is the real enforcement; this gives a clean error.
      const { data: me } = await supabase.auth.getUser();
      const { data: myRow } = me?.user
        ? await supabase.from('users').select('role, is_active').eq('id', me.user.id).maybeSingle()
        : { data: null };
      if (!myRow?.is_active || !['admin', 'super_admin'].includes(myRow.role)) {
        setErrorMessage('শুধু অ্যাডমিন/সুপার অ্যাডমিন অ্যাকাউন্ট তৈরি করতে পারবেন।');
        setState('error');
        return;
      }
      if (role === 'super_admin' && myRow.role !== 'super_admin') {
        setErrorMessage('সুপার অ্যাডমিন ভূমিকা শুধু সুপার অ্যাডমিনই দিতে পারবেন।');
        setState('error');
        return;
      }
      // Duplicate guards (list already excludes members with accounts).
      const { data: existingUser } = await supabase
        .from('users').select('id').eq('email', email).maybeSingle();
      if (existingUser) {
        setErrorMessage('এই ইমেল দিয়ে আগেই অ্যাকাউন্ট আছে। অন্য ইমেল দিন।');
        setState('error');
        return;
      }
      const { data: memberRow } = await supabase
        .from('members').select('id, user_id, email').eq('id', selectedMember.id).single();
      if (!memberRow) throw new Error('member-not-found');
      if (memberRow.user_id) {
        setErrorMessage('এই সদস্যের আগেই লগইন অ্যাকাউন্ট আছে।');
        setState('error');
        loadMembersWithoutAccount();
        return;
      }

      // Create auth account without touching the admin session.
      const { user: authUser, hasSession } = await signUpMemberAccount(
        email, password.trim(), selectedMember.fullName,
      );
      // Supabase obfuscates duplicate signups: user with no identities.
      if (!authUser || (authUser.identities && authUser.identities.length === 0)) {
        setErrorMessage('এই ইমেল দিয়ে আগেই অ্যাকাউন্ট আছে।');
        setState('error');
        return;
      }
      const uid = authUser.id;

      // public.users row: handle_new_user() trigger already inserted it,
      // so upsert-ignore instead of insert (insert gave a 409 in console).
      const { error: userError } = await supabase
        .from('users')
        .upsert({ id: uid, email, role: 'member' }, { onConflict: 'id', ignoreDuplicates: true });
      if (userError) throw userError;

      // Assign chosen role. Trigger created the row as 'member' (nobody
      // can self-assign a privileged role at signup); only an admin
      // session can promote it here, enforced by RLS users_update_admin.
      if (role !== 'member') {
        const { data: promoted, error: roleError } = await supabase
          .from('users')
          .update({ role, updated_at: new Date().toISOString() })
          .eq('id', uid)
          .select('role')
          .single();
        if (roleError || promoted?.role !== role) {
          throw new Error('role-assign-failed');
        }
      }
      setCreatedRole(role);

      // Link member -> login account.
      const { error: linkError } = await supabase
        .from('members')
        .update({ user_id: uid, email: memberRow.email || email, intended_role: role, updated_at: new Date().toISOString() })
        .eq('id', selectedMember.id);
      if (linkError) {
        // Pre-SQL-patch DBs have no intended_role column; link must still work.
        const { error: retryError } = await supabase
          .from('members')
          .update({ user_id: uid, email: memberRow.email || email, updated_at: new Date().toISOString() })
          .eq('id', selectedMember.id);
        if (retryError) throw retryError;
      }

      setCreatedPassword(password.trim());
      if (!hasSession) {
        // "Confirm email" still ON: account exists but cannot log in yet.
        setErrorMessage('অ্যাকাউন্ট তৈরি হয়েছে। লগইনের আগে Supabase → Authentication → Providers → Email থেকে "Confirm email" বন্ধ করে দিন।');
        setState('error');
      } else {
        setState('done');
      }
      loadMembersWithoutAccount();
    } catch (err: any) {
      console.error('CreateMemberAccount error:', err);
      let msg = 'অ্যাকাউন্ট তৈরি করতে সমস্যা। আবার চেষ্টা করুন।';
      if (err.message?.includes('already registered') || err.message?.includes('already been registered'))
        msg = 'এই ইমেল দিয়ে আগেই অ্যাকাউন্ট আছে।';
      else if (err.status === 429)
        msg = 'এখন অনেক চেষ্টা হয়েছে, কিছুক্ষণ পর আবার চেষ্টা করুন।';
      else if (err.message === 'role-assign-failed')
        msg = 'অ্যাকাউন্ট তৈরি হয়েছে, কিন্তু ভূমিকা সেট করা যায়নি। Users পেজ থেকে ভূমিকা বদলে দিন।';
      else if (err.message === 'member-not-found')
        msg = 'সদস্য খুঁজে পাওয়া যায়নি। পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।';
      setErrorMessage(msg);
      setState('error');
    }
  };

  const reset = () => {
    setSelectedMember(null);
    setSearchTerm('');
    setLoginEmail('');
    setPassword(generatePassword());
    setCreatedPassword('');
    setRole('member');
    setErrorMessage('');
    setState('idle');
  };

  const whatsappMessage = `আসসালামু আলাইকুম, আপনার সমিতি অ্যাপের লগইন তথ্য:\nইমেল: ${loginEmail}\nপাসওয়ার্ড: ${createdPassword}\nভূমিকা: ${roleLabelBn(createdRole)}\nলগইন করে Settings থেকে পাসওয়ার্ড বদলে নেবেন।`;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top bar */}
      <header className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-slate-100">
        <div className="max-w-xl mx-auto px-4 h-14 flex items-center gap-3">
          <button
            onClick={() => navigate('/users')}
            aria-label="ফিরে যান"
            className="w-10 h-10 -ml-2 rounded-full flex items-center justify-center text-slate-500 active:bg-slate-100"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-base sm:text-lg font-bold text-slate-900">লগইন অ্যাকাউন্ট তৈরি</h1>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-4 py-5 sm:py-8 pb-10">
        {!authLoading && !isAdmin ? (
          <section className="rounded-2xl bg-white border border-red-100 shadow-sm p-6 text-center space-y-2">
            <p className="font-semibold text-slate-800">প্রবেশাধিকার নেই</p>
            <p className="text-sm text-slate-500">শুধু অ্যাডমিন/সুপার অ্যাডমিন লগইন অ্যাকাউন্ট তৈরি করতে পারবেন।</p>
          </section>
        ) : (<>
        {state === 'done' ? (
          /* ── Success ── */
          <section className="rounded-2xl bg-white border border-emerald-100 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="text-center space-y-2">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7" style={{ color: GREEN }} />
              </div>
              <p className="font-semibold text-slate-800">
                {selectedMember?.fullName}
                <span className="text-slate-400 font-normal"> · {selectedMember?.memberId}</span>
              </p>
              <p className="text-sm text-slate-500">
                অ্যাকাউন্ট তৈরি হয়েছে। পাসওয়ার্ডটা সদস্যকে দিয়ে দিন — লগইন করে তিনি নিজে বদলে নেবেন।
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 space-y-1.5 text-sm break-all">
              <p><span className="text-slate-400">ইমেল:</span> <span className="font-medium text-slate-800">{loginEmail}</span></p>
              <p><span className="text-slate-400">ভূমিকা:</span> <span className="font-medium text-slate-800">{roleLabelBn(createdRole)}</span></p>
              <p className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-slate-400 shrink-0" />
                <code className="font-bold tracking-wide text-slate-800">{createdPassword}</code>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => copyText(createdPassword, 'pw')}
                className="min-h-[48px] rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 active:bg-slate-50"
              >
                <Copy className="w-4 h-4" /> {copied === 'pw' ? 'কপি হয়েছে' : 'পাসওয়ার্ড কপি'}
              </button>
              <button
                type="button"
                onClick={() => copyText(whatsappMessage, 'msg')}
                className="min-h-[48px] rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 active:bg-slate-50"
              >
                <Copy className="w-4 h-4" /> {copied === 'msg' ? 'কপি হয়েছে' : 'WhatsApp বার্তা'}
              </button>
            </div>

            <button
              type="button"
              onClick={reset}
              className="w-full min-h-[52px] rounded-xl text-sm font-semibold text-white shadow-md shadow-green-900/20 active:opacity-90"
              style={{ backgroundColor: GREEN }}
            >
              আরেকটি অ্যাকাউন্ট তৈরি করুন
            </button>
          </section>
        ) : (
          /* ── Form ── */
          <form onSubmit={handleCreate} className="space-y-4">
            {/* Member picker */}
            <section className="rounded-2xl bg-white border border-slate-100 shadow-sm p-4 sm:p-5 space-y-3">
              <label className={labelCls} htmlFor="member-search">
                সদস্য নির্বাচন করুন <span className="text-red-400">*</span>
              </label>

              {selectedMember ? (
                <div className="flex items-center gap-3 rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3">
                  <UserCircle className="w-8 h-8 shrink-0" style={{ color: GREEN }} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-800 truncate">{selectedMember.fullName}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {selectedMember.memberId}{selectedMember.phone ? ` · ${selectedMember.phone}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setSelectedMember(null); setLoginEmail(''); setRole('member'); }}
                    aria-label="সদস্য বদলান"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-slate-400 active:bg-white shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <input
                      id="member-search"
                      type="search"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="নাম, আইডি বা ফোন দিয়ে খুঁজুন…"
                      className={`${inputCls} pl-10`}
                    />
                  </div>

                  {loadingMembers ? (
                    <p className="flex items-center gap-2 text-sm text-slate-400 py-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> সদস্য লোড হচ্ছে…
                    </p>
                  ) : filteredMembers.length > 0 ? (
                    <ul className="divide-y divide-slate-50 rounded-xl border border-slate-100 overflow-hidden max-h-72 overflow-y-auto">
                      {filteredMembers.map((m) => (
                        <li key={m.id}>
                          <button
                            type="button"
                            onClick={() => { setSelectedMember(m); setSearchTerm(''); setLoginEmail(m.email || ''); setRole(m.intendedRole ?? 'member'); }}
                            className="w-full min-h-[56px] text-left px-4 py-2.5 flex items-center gap-3 active:bg-emerald-50 hover:bg-emerald-50/60 transition-colors"
                          >
                            <UserCircle className="w-6 h-6 text-slate-300 shrink-0" />
                            <span className="min-w-0">
                              <span className="block text-sm font-medium text-slate-800 truncate">{m.fullName}</span>
                              <span className="block text-xs text-slate-400 truncate">
                                {m.memberId}{m.phone ? ` · ${m.phone}` : ''}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-400 py-2">
                      {members.length === 0
                        ? 'সব সদস্যেরই লগইন অ্যাকাউন্ট আছে।'
                        : 'এই খোঁজে কোনো সদস্য পাওয়া যায়নি।'}
                    </p>
                  )}
                </>
              )}
            </section>

            {/* Email + password */}
            <section className="rounded-2xl bg-white border border-slate-100 shadow-sm p-4 sm:p-5 space-y-4">
              <div>
                <label className={labelCls} htmlFor="login-email">
                  লগইন ইমেল <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  <input
                    id="login-email"
                    type="email"
                    inputMode="email"
                    autoComplete="off"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="member@email.com"
                    disabled={state === 'loading'}
                    required
                    className={`${inputCls} pl-10`}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls} htmlFor="member-password">
                  পাসওয়ার্ড সেট করুন <span className="text-red-400">*</span>
                </label>
                <div className="flex gap-2">
                  <input
                    id="member-password"
                    type="text"
                    autoComplete="off"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={state === 'loading'}
                    className={`${inputCls} flex-1 font-mono tracking-wide`}
                  />
                  <button
                    type="button"
                    onClick={() => setPassword(generatePassword())}
                    aria-label="নতুন পাসওয়ার্ড বানান"
                    className="min-w-[48px] min-h-[48px] rounded-xl border border-slate-200 bg-white text-slate-600 inline-flex items-center justify-center gap-1.5 px-3 text-sm font-semibold active:bg-slate-50 shrink-0"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span className="hidden sm:inline">নতুন</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(password, 'pw')}
                    aria-label="পাসওয়ার্ড কপি করুন"
                    className="min-w-[48px] min-h-[48px] rounded-xl border border-slate-200 bg-white text-slate-600 inline-flex items-center justify-center gap-1.5 px-3 text-sm font-semibold active:bg-slate-50 shrink-0"
                  >
                    <Copy className="w-4 h-4" />
                    <span className="hidden sm:inline">{copied === 'pw' ? 'কপি হয়েছে' : 'কপি'}</span>
                  </button>
                </div>
              </div>
              <div>
                <label className={labelCls} htmlFor="member-role">
                  ভূমিকা (Role) <span className="text-red-400">*</span>
                </label>
                <select
                  id="member-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as AssignableRole)}
                  disabled={state === 'loading'}
                  className={inputCls}
                >
                  {ASSIGNABLE_ROLES
                    .filter((r) => r !== 'super_admin' || myRole === 'super_admin')
                    .map((r) => (
                      <option key={r} value={r}>{ROLE_LABELS_BN[r]}</option>
                    ))}
                </select>
                {selectedMember?.intendedRole && (
                  <p className="mt-1.5 text-xs text-slate-400">
                    সদস্য যোগ করার সময় দেওয়া ভূমিকা: {roleLabelBn(selectedMember.intendedRole)}
                  </p>
                )}
              </div>
            </section>

            {state === 'error' && errorMessage && (
              <div role="alert" className="rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-600">
                {errorMessage}
                {createdPassword && (
                  <p className="mt-1.5">পাসওয়ার্ড: <code className="font-bold">{createdPassword}</code></p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={state === 'loading' || !selectedMember}
              className="w-full min-h-[52px] rounded-xl text-base font-semibold text-white shadow-md shadow-green-900/20 inline-flex items-center justify-center gap-2 disabled:opacity-40 active:opacity-90 transition-opacity"
              style={{ backgroundColor: GREEN }}
            >
              {state === 'loading' ? (
                <><Loader2 className="w-5 h-5 animate-spin" /> তৈরি হচ্ছে…</>
              ) : (
                'অ্যাকাউন্ট তৈরি করুন'
              )}
            </button>
          </form>
        )}
        </>)}
      </main>
    </div>
  );
}
