// src/modules/members/components/profile/self/tabs/SelfPersonalTab.tsx
// নিজের প্রোফাইল — Personal Info ট্যাব: admin view-এর PersonalInfoSection-এর same card design,
// member-এর তথ্য দেখানোর + edit mode-এ amber-tinted input দিয়ে তথ্য পরিবর্তন (Firebase এ save)
// • Verification ও System Metadata card এখানে দেখানো হয় না
// • Membership/Financial fields system-managed — এগুলো শুধু দেখানো হয়, edit হয় না
import React, { useEffect, useState } from 'react';
import {
  User, Phone, Mail, Users, Pencil, CreditCard, Heart, Briefcase,
  MapPin, Calendar, ShieldCheck, IdCard, Home, Banknote, CheckCircle,
  Save, X, Lock, Clock,
} from 'lucide-react';
import { supabase } from '../../../../../../services/supabase/client';
import type { MemberProfileFullData } from '../../../../types/profile';
import { formatDateBD, formatDateTimeBD } from '../../helpers';
import { memberService } from '../../../../services/memberService';
import { useAuth } from '../../../../../../app/providers/AuthProvider';
import type { Member } from '../../../../types/member';

interface Props {
  data: MemberProfileFullData;
  onSaved?: () => void;
}

/* ─── Display helpers (same language as PersonalInfoSection) ──────── */
const NILL = <span className="text-gray-300">—</span>;
const fmtText = (v?: string | number | null) => (v !== undefined && v !== null && String(v).trim() ? String(v) : NILL);
const fmtDate = (v?: string) => (v ? formatDateBD(v) : NILL);
const fmtNum = (v?: number | null) => (v !== undefined && v !== null ? v.toLocaleString('en-US') : NILL);
const fmtCur = (v?: number | null) => (v !== undefined && v !== null ? `৳${v.toLocaleString('en-US')}` : NILL);

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];
const GENDER_BN: Record<string, string> = { male: 'পুরুষ', female: 'মহিলা', other: 'অন্যান্য' };

/* Firestore-এ raw gender key, UI-তে Bangla label — save-এর সময় reverse map */
const GENDER_KEY_FROM_BN = (bn: string): 'male' | 'female' | 'other' =>
  GENDER_BN.male === bn ? 'male' : GENDER_BN.female === bn ? 'female' : 'other';

/* ─── Card wrapper ───────────────────────────────────────────────── */
const Card: React.FC<{ title: string; icon: React.ReactNode; accent: string; children: React.ReactNode }> =
  ({ title, icon, accent, children }) => (
    <div className="bg-white rounded-xl border border-gray-100 overflow-hidden shadow-sm hover:shadow-md transition-shadow duration-300">
      <div className={`px-4 py-2 bg-gradient-to-r ${accent} flex items-center gap-2`}>
        <div className="w-6 h-6 rounded-lg bg-white/20 flex items-center justify-center text-white flex-shrink-0 backdrop-blur-sm">
          {icon}
        </div>
        <h3 className="font-semibold text-white text-[12px] tracking-wide">{title}</h3>
      </div>
      <div className="px-4 py-1">{children}</div>
    </div>
  );

/* ─── Read-only row (admin view-এর FieldRow-এর same design) ─────── */
const RRow: React.FC<{ label: string; value: React.ReactNode; icon?: React.ReactNode; wide?: boolean; muted?: boolean }> =
  ({ label, value, icon, wide, muted }) => (
    <div className={`flex items-center gap-2 py-1.5 ${wide ? '' : 'border-b border-gray-50'} last:border-0`}>
      {icon && (
        <div className="flex-shrink-0 w-5 text-gray-300 flex items-center justify-center">{icon}</div>
      )}
      <div className="flex-shrink-0 w-full sm:w-40 lg:w-44">
        <span className="text-[10px] uppercase tracking-[.12em] text-gray-400 font-semibold leading-none block sm:hidden">{label}</span>
        <span className="hidden sm:block text-[11px] text-gray-500 font-medium leading-snug">{label}</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className={`text-[12px] leading-snug break-words ${muted ? 'text-gray-400' : 'text-gray-800 font-medium'}`}>{value}</p>
      </div>
    </div>
  );

/* ─── Editable row — edit mode-এ amber-tinted input (halka dosor color) ── */
const INPUT_CLS =
  'w-full text-[12px] px-2 py-1.5 rounded-lg border border-amber-300 bg-amber-50/80 text-gray-800 ' +
  'focus:outline-none focus:ring-2 focus:ring-amber-300 focus:bg-amber-50 transition';

const ERow: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  icon?: React.ReactNode;
  input?: 'text' | 'select' | 'date' | 'checkbox';
  options?: string[];
  wide?: boolean;
  disabled?: boolean;
  placeholder?: string;
}> = ({ label, value, onChange, icon, input = 'text', options, wide, disabled, placeholder }) => (
  <div className={`flex items-center gap-2 py-1 ${wide ? '' : 'border-b border-amber-100/70'} last:border-0`}>
    {icon && (
      <div className="flex-shrink-0 w-5 text-amber-300 flex items-center justify-center">{icon}</div>
    )}
    <div className="flex-shrink-0 w-full sm:w-36 lg:w-40 text-[11px] text-amber-700 font-medium leading-snug">{label}</div>
    <div className="flex-1 min-w-0">
      {input === 'select' && (
        <select
          className={INPUT_CLS}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        >
          <option value="">—</option>
          {options?.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      )}
      {input === 'checkbox' ? (
        <label className="inline-flex items-center gap-2 text-[12px] text-gray-700 cursor-pointer">
          <input
            type="checkbox"
            checked={value === 'yes'}
            onChange={(e) => onChange(e.target.checked ? 'yes' : '')}
            className="w-4 h-4 accent-amber-600"
          />
          Yes
        </label>
      ) : (
        <input
          type={input === 'date' ? 'date' : 'text'}
          className={INPUT_CLS}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  </div>
);

/* ─── Sensitive read-only row — edit mode-এও read-only, admin badge show hoy ── */
const SensitiveRow: React.FC<{ label: string; value: React.ReactNode; icon?: React.ReactNode; wide?: boolean }> =
  ({ label, value, icon, wide }) => (
    <div className={`flex items-center gap-2 py-1 ${wide ? '' : 'border-b border-amber-100/70'} last:border-0`}>
      {icon && (
        <div className="flex-shrink-0 w-5 text-gray-300 flex items-center justify-center">{icon}</div>
      )}
      <div className="flex-shrink-0 w-full sm:w-36 lg:w-40 text-[11px] text-amber-700 font-medium leading-snug">{label}</div>
      <div className="flex-1 min-w-0">
        <p className="text-[12px] leading-snug break-words text-gray-500">{value}</p>
      </div>
      <span className="flex-shrink-0 inline-flex items-center gap-0.5 text-[10px] text-amber-600 bg-amber-50 border border-amber-200 rounded-full px-1.5 py-0.5 font-medium">
        <Lock size={9} />
        Admin
      </span>
    </div>
  );

/* ─── Badge helpers ──────────────────────────────────────────────── */
const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const map: Record<string, { cls: string; label: string }> = {
    active:   { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Active' },
    pending:  { cls: 'bg-amber-50 text-amber-700 border-amber-200',       label: 'Pending' },
    inactive: { cls: 'bg-gray-50 text-gray-500 border-gray-200',          label: 'Inactive' },
  };
  const s = map[status] || map.inactive;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${s.cls}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {s.label}
    </span>
  );
};

const RoleBadge: React.FC<{ role: string }> = ({ role }) => {
  const labels: Record<string, string> = {
    super_admin: 'Super Admin', admin: 'Admin', president: 'President',
    manager: 'Manager', accountant: 'Accountant', cashier: 'Cashier',
    collector: 'Collector', member: 'Member',
  };
  const cls: Record<string, string> = {
    super_admin: 'bg-purple-100 text-purple-700 border-purple-200',
    admin: 'bg-purple-100 text-purple-700 border-purple-200',
    president: 'bg-indigo-100 text-indigo-700 border-indigo-200',
    manager: 'bg-amber-100 text-amber-700 border-amber-200',
    accountant: 'bg-indigo-100 text-indigo-700 border-indigo-200',
    cashier: 'bg-blue-100 text-blue-700 border-blue-200',
    collector: 'bg-teal-100 text-teal-700 border-teal-200',
    member: 'bg-gray-100 text-gray-600 border-gray-200',
  };
  const c = cls[role] || cls.member;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${c}`}>
      {labels[role] || role}
    </span>
  );
};

const BloodGroupBadge: React.FC<{ group: string }> = ({ group }) => (
  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 text-red-600 text-xs font-bold border border-red-100">
    <Heart size={11} className="-ml-0.5" />
    {group}
  </span>
);

const isoToInputDate = (iso: string) => (iso ? iso.split('T')[0] : '');

/* ─── Edit state — শুধু normal (member-owned) fields.
   Sensitive: NID / Nominee / Photo — admin-edit-only, এখানে input নেই
   Nominee share — somity-তে concept নেই, field-ই থাকছে না */
interface EditState {
  fullName: string;
  firstName: string;
  middleName: string;
  lastName: string;
  dob: string;
  genderBn: string;
  bloodGroup: string;
  occupation: string;
  phone: string;
  alternatePhone: string;
  email: string;
  fatherName: string;
  motherName: string;
  spouseName: string;
  addressCountry: string;
  addressDivision: string;
  addressDistrict: string;
  addressUpazila: string;
  addressUnion: string;
  addressVillage: string;
  presentAddress: string;
  sameAsPresent: string; // 'yes' | ''
  permanentAddress: string;
}

const freshDraft = (p: MemberProfileFullData['personal']): EditState => ({
  fullName: p.fullName || '',
  firstName: p.firstName || '',
  middleName: p.middleName || '',
  lastName: p.lastName || '',
  dob: isoToInputDate(p.dob || ''),
  genderBn: p.gender || '',
  bloodGroup: p.bloodGroup || '',
  occupation: p.occupation || '',
  phone: p.phone || '',
  alternatePhone: p.alternatePhone || '',
  email: p.email || '',
  fatherName: p.fatherName || '',
  motherName: p.motherName || '',
  spouseName: p.spouseName || '',
  addressCountry: p.addressCountry || 'Bangladesh',
  addressDivision: p.addressDivision || '',
  addressDistrict: p.addressDistrict || '',
  addressUpazila: p.addressUpazila || '',
  addressUnion: p.addressUnion || '',
  addressVillage: p.addressVillage || '',
  presentAddress: p.presentAddress || '',
  sameAsPresent: p.addressSameAsPresent ? 'yes' : '',
  permanentAddress: p.permanentAddress || '',
});

const SelfPersonalTab: React.FC<Props> = ({ data, onSaved }) => {
  const p = data.personal;
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [draft, setDraft] = useState<EditState>(() => freshDraft(p));

  /* Lightweight audit — "last edited by" name resolution (uid → fullName) */
  const [editedByName, setEditedByName] = useState<string>('');
  useEffect(() => {
    const uid = p.updatedBy;
    if (!uid || uid === 'system') return;
    const fetchName = async () => {
      try {
        // `users` has no name columns; resolve the editor's display name via
        // `members` (members.user_id -> users.id) using the canonical 3 name fields.
        const { data } = await supabase
          .from('members')
          .select('first_name, middle_name, last_name')
          .eq('user_id', uid)
          .maybeSingle();
        if (data) {
          setEditedByName([data.first_name, data.middle_name, data.last_name].filter(Boolean).join(' '));
        } else {
          setEditedByName('');
        }
      } catch {
        setEditedByName('');
      }
    };
    fetchName();
  }, [p.updatedBy]);

  const set = (patch: Partial<EditState>) => setDraft((d) => ({ ...d, ...patch }));

  const startEdit = () => {
    setDraft(freshDraft(p));
    setEditing(true);
    setMessage(null);
  };

  const cancelEdit = () => {
    setEditing(false);
    setMessage(null);
  };

  /** Save — Firestore-এ real write.
   * • DOB future date block
   * • email format check (খালি হলে skip)
   * • NID / nominee / photo এখানে write হয় না — sensitive, admin edit-ই করে */
  const handleSave = async () => {
    if (!draft.fullName.trim()) {
      setMessage({ ok: false, text: 'নাম অবশ্যই দিতে হবে।' });
      return;
    }
    if (!draft.phone.trim()) {
      setMessage({ ok: false, text: 'মোবাইল নম্বর অবশ্যই দিতে হবে।' });
      return;
    }
    if (draft.dob && new Date(draft.dob) > new Date()) {
      setMessage({ ok: false, text: 'জন্ম তারিখ ভবিষ্যতের হতে পারে না।' });
      return;
    }
    const em = draft.email.trim();
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      setMessage({ ok: false, text: 'ইমেইল ফরম্যাট সঠিক নয়।' });
      return;
    }

    setSaving(true);
    try {
      const updateData: Partial<Member> = {
        firstName: draft.firstName.trim(),
        middleName: draft.middleName.trim() || undefined,
        lastName: draft.lastName.trim(),
        fullName: draft.fullName.trim(),
        phone: draft.phone.trim(),
        alternatePhone: draft.alternatePhone.trim() || undefined,
        email: em || undefined,
        dateOfBirth: draft.dob,
        gender: GENDER_KEY_FROM_BN(draft.genderBn),
        bloodGroup: draft.bloodGroup,
        occupation: draft.occupation.trim() || undefined,
        fatherName: draft.fatherName.trim(),
        motherName: draft.motherName.trim(),
        spouseName: draft.spouseName.trim() || undefined,
        address: {
          country: draft.addressCountry.trim() || 'Bangladesh',
          division: draft.addressDivision.trim(),
          district: draft.addressDistrict.trim(),
          upazila: draft.addressUpazila.trim(),
          union: draft.addressUnion.trim(),
          village: draft.addressVillage.trim(),
          presentAddress: draft.presentAddress.trim(),
          // same-as-present হলে permanent ফাঁকা রাখা হয় (EditMember pattern)
          permanentAddress: draft.sameAsPresent ? '' : draft.permanentAddress.trim(),
          sameAsPresent: draft.sameAsPresent === 'yes',
        },
      };
      await memberService.updateMember(data.memberId, updateData);
      setEditing(false);
      setMessage({ ok: true, text: '✅ আপনার তথ্য Firestore-এ আপডেট হয়েছে।' });
      onSaved?.();
    } catch (err: any) {
      console.error('Self profile save failed:', err);
      setMessage({ ok: false, text: err?.message || 'Save করা যায়নি। আবার চেষ্টা করুন।' });
    } finally {
      setSaving(false);
    }
  };

  const genderDisplay = p.gender
    ? (
      <span className="inline-flex items-center gap-1.5">
        <span className="text-base leading-none">
          {p.gender === GENDER_BN.male ? '♂' : p.gender === GENDER_BN.female ? '♀' : '⚥'}
        </span>
        {p.gender}
      </span>
    )
    : NILL;

  const sysNote = (
    <p className="mb-1 mt-2 text-[11px] text-gray-400 flex items-center gap-1">
      <CheckCircle size={12} className="text-emerald-400" />
      এগুলো system auto-update করে — এখানে edit করা যাবে না
    </p>
  );

  return (
    <div className="space-y-3">

      {/* ═══ Top bar — Edit / Save option + lightweight audit (last edited by) ═══ */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-bold text-gray-800 mr-auto">আমার তথ্য</h2>
          {!editing ? (
            <button
              onClick={startEdit}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl transition-colors text-xs font-semibold border border-emerald-100 shadow-sm"
            >
              <Pencil size={14} />
              Edit
            </button>
          ) : (
            <>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-green-700 hover:bg-green-800 disabled:opacity-60 text-white rounded-xl transition-colors text-xs font-semibold shadow-sm"
              >
                <Save size={14} />
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button
                onClick={cancelEdit}
                disabled={saving}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-white text-gray-600 hover:bg-gray-100 disabled:opacity-60 rounded-xl transition-colors text-xs font-semibold border border-gray-200"
              >
                <X size={14} />
                Cancel
              </button>
            </>
          )}
        </div>
        {/* Audit — last edit kkon, kobe (lightweight, full audit_logs nei) */}
        {p.updatedAt && (
          <p className="flex items-center gap-1 text-[11px] text-gray-400">
            <Clock size={11} />
            Last edited by{' '}
            <span className="text-gray-500 font-medium">
              {p.updatedBy && p.updatedBy !== 'system'
                ? (editedByName || p.updatedBy)
                : 'System/Admin'}
            </span>{' '}
            on {formatDateTimeBD(p.updatedAt)}
          </p>
        )}
      </div>

      {editing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-[12px] text-amber-800 shadow-sm">
          <span className="font-semibold">Edit mode</span> — নিচের amber-colored input-গুলোতে আপনার তথ্য পরিবর্তন করুন।
          Save দিলে Firestore-এ আপডেট হবে। Membership ও Financial field system-managed, তাই এগুলো edit করা যাবে না।
          NID, Nominee ও Photo field-গুলো sensitive — শুধু Admin edit করতে পারে, এখানে শুধু দেখা যাচ্ছে।
        </div>
      )}
      {message && (
        <div
          role="status"
          className={`rounded-xl px-4 py-2 text-[12px] font-medium shadow-sm ${
            message.ok
              ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* ═══ Grid: left (Personal / Membership / Financial) + right (Contact / Family & Nominee / Address) ═══ */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.5fr] gap-3">

        {/* ───── LEFT COLUMN ───── */}
        <div className="space-y-3">

          {/* A. Personal Information */}
          <Card title="Personal Information" icon={<User size={15} />} accent="from-emerald-600 to-teal-700">
            {editing ? (
              <>
                <div className="flex items-center gap-2 py-1.5 border-b border-amber-100/70">
                  <div className="flex-shrink-0 w-full sm:w-36 lg:w-40 text-[11px] text-amber-700 font-medium">Member ID</div>
                  <span className="flex-1 font-mono text-xs bg-amber-50 px-2 py-0.5 rounded text-amber-700 border border-amber-200">{p.memberId}</span>
                </div>
                <ERow label="Full Name" value={draft.fullName} onChange={(v) => set({ fullName: v })} icon={<User size={14} />} />
                <ERow label="First Name" value={draft.firstName} onChange={(v) => set({ firstName: v })} icon={<User size={14} />} />
                <ERow label="Middle Name" value={draft.middleName} onChange={(v) => set({ middleName: v })} icon={<User size={14} />} />
                <ERow label="Last Name" value={draft.lastName} onChange={(v) => set({ lastName: v })} icon={<User size={14} />} />
                <ERow label="Occupation" value={draft.occupation} onChange={(v) => set({ occupation: v })} icon={<Briefcase size={14} />} />
                <ERow label="Date of Birth" value={draft.dob} onChange={(v) => set({ dob: v })} input="date" icon={<Calendar size={14} />} />
                <SensitiveRow
                  label="National ID (NID)"
                  value={p.nidNumber ? <span className="font-mono">{p.nidNumber}</span> : NILL}
                  icon={<CreditCard size={14} />}
                />
                <ERow label="Gender" value={draft.genderBn} onChange={(v) => set({ genderBn: v })} input="select" options={Object.values(GENDER_BN)} icon={<User size={14} />} />
                <ERow label="Blood Group" value={draft.bloodGroup} onChange={(v) => set({ bloodGroup: v })} input="select" options={BLOOD_GROUPS} icon={<Heart size={14} />} />
              </>
            ) : (
              <>
                <RRow
                  label="Member ID"
                  value={<span className="font-mono text-xs bg-gray-50 px-2 py-0.5 rounded text-gray-600 border border-gray-100">{p.memberId}</span>}
                  icon={<IdCard size={14} />}
                />
                <RRow label="Full Name" value={fmtText(p.fullName)} icon={<User size={14} />} />
                <RRow label="First Name" value={fmtText(p.firstName)} icon={<User size={14} />} />
                <RRow label="Middle Name" value={fmtText(p.middleName)} icon={<User size={14} />} />
                <RRow label="Last Name" value={fmtText(p.lastName)} icon={<User size={14} />} />
                <RRow label="National ID (NID)" value={p.nidNumber ? <span className="font-mono">{p.nidNumber}</span> : NILL} icon={<CreditCard size={14} />} />
                <RRow label="Date of Birth" value={fmtDate(p.dob)} icon={<Calendar size={14} />} />
                <RRow label="Gender" value={genderDisplay} icon={<User size={14} />} />
                <RRow label="Blood Group" value={p.bloodGroup ? <BloodGroupBadge group={p.bloodGroup} /> : NILL} icon={<Heart size={14} className="text-red-400" />} />
                <RRow label="Occupation" value={fmtText(p.occupation)} icon={<Briefcase size={14} />} />
              </>
            )}
          </Card>

          {/* F. Membership Details — read-only (system-managed) */}
          <Card title="Membership Details" icon={<ShieldCheck size={15} />} accent="from-indigo-600 to-blue-700">
            {editing && sysNote}
            <RRow label="Date of Joining" value={fmtDate(p.joinDate)} icon={<Calendar size={14} />} />
            <RRow label="Position" value={fmtText(p.position)} icon={<ShieldCheck size={14} />} />
            <RRow
              label="Role"
              value={<RoleBadge role={p.role || 'member'} />}
              icon={<ShieldCheck size={14} />}
            />
            <RRow label="Membership Status" value={<StatusBadge status={p.status} />} icon={<ShieldCheck size={14} />} />
            <RRow label="Share Count" value={fmtNum(p.shareCount)} icon={<Banknote size={14} />} />
            <RRow label="Fee Per Share" value={fmtCur(p.perShareFee)} icon={<Banknote size={14} />} />
            <RRow label="Monthly Fee" value={fmtCur(p.monthlyFee)} icon={<Banknote size={14} />} />
            <RRow label="Total Share Value" value={fmtCur(p.totalShareValue)} icon={<Banknote size={14} />} />
          </Card>

          {/* G. Financial Details — read-only (system-managed) */}
          <Card title="Financial Details" icon={<Banknote size={15} />} accent="from-amber-600 to-orange-700">
            {editing && sysNote}
            <RRow label="Total Savings" value={fmtCur(p.totalSavings)} icon={<Banknote size={14} />} />
            <RRow label="Total Fees Paid" value={fmtCur(p.totalFeesPaid)} icon={<Banknote size={14} />} />
            <RRow label="Pending Months" value={fmtNum(p.totalPendingMonths)} icon={<Calendar size={14} />} />
            <RRow label="Monthly Due" value={fmtCur(p.monthlyDueAmount)} icon={<Banknote size={14} />} />
            <RRow label="Total Pending Amount" value={fmtCur(p.totalPendingAmount)} icon={<Banknote size={14} />} />
            <RRow
              label="Has Active Loan?"
              value={
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  p.isLoanActive ? 'bg-red-50 text-red-600 border border-red-100' : 'bg-gray-50 text-gray-500 border border-gray-200'
                }`}>
                  <span className="w-1.5 h-1.5 rounded-full bg-current" />
                  {p.isLoanActive ? 'Yes' : 'No'}
                </span>
              }
              icon={<CheckCircle size={14} />}
            />
            <RRow label="Last Fee Paid" value={p.lastFeePaidMonth ? `${p.lastFeePaidMonth} ${p.lastFeePaidYear ?? ''}`.trim() : NILL} icon={<Calendar size={14} />} />
          </Card>

        </div>

        {/* ───── RIGHT COLUMN ───── */}
        <div className="space-y-3">

          {/* B. Contact Information */}
          <Card title="Contact Information" icon={<Phone size={15} />} accent="from-sky-600 to-blue-700">
            {editing ? (
              <>
                <ERow label="Primary Mobile" value={draft.phone} onChange={(v) => set({ phone: v })} icon={<Phone size={14} />} />
                <ERow label="Alternate Mobile" value={draft.alternatePhone} onChange={(v) => set({ alternatePhone: v })} icon={<Phone size={14} />} />
                <ERow label="Email" value={draft.email} onChange={(v) => set({ email: v })} icon={<Mail size={14} />} />
              </>
            ) : (
              <>
                <RRow
                  label="Primary Mobile"
                  value={<a href={`tel:${p.phone}`} className="text-sky-700 hover:text-sky-800 hover:underline font-semibold">{p.phone}</a>}
                  icon={<Phone size={14} />}
                />
                {p.alternatePhone && (
                  <RRow
                    label="Alternate Mobile"
                    value={<a href={`tel:${p.alternatePhone}`} className="text-gray-700 hover:text-sky-700 hover:underline">{p.alternatePhone}</a>}
                    icon={<Phone size={14} />}
                  />
                )}
                <RRow
                  label="Email"
                  value={p.email ? <a href={`mailto:${p.email}`} className="text-sky-700 hover:text-sky-800 hover:underline break-all">{p.email}</a> : NILL}
                  icon={<Mail size={14} />}
                />
              </>
            )}
          </Card>

          {/* C. Family & Nominee */}
          <Card title="Family & Nominee" icon={<Users size={15} />} accent="from-purple-600 to-violet-700">
            {editing ? (
              <>
                <ERow label="Father's Name" value={draft.fatherName} onChange={(v) => set({ fatherName: v })} icon={<Users size={14} />} />
                <ERow label="Mother's Name" value={draft.motherName} onChange={(v) => set({ motherName: v })} icon={<Users size={14} />} />
                <ERow label="Spouse's Name" value={draft.spouseName} onChange={(v) => set({ spouseName: v })} icon={<Heart size={14} />} />
                <div className="my-2 border-t border-dashed border-amber-200" />
                <SensitiveRow label="Nominee Name" value={fmtText(p.nomineeName)} icon={<Users size={14} />} />
                <SensitiveRow label="Nominee Relation" value={fmtText(p.nomineeRelation)} icon={<Users size={14} />} />
                <SensitiveRow label="Nominee NID" value={fmtText(p.nomineeNid)} icon={<CreditCard size={14} />} />
                <SensitiveRow label="Nominee Phone" value={fmtText(p.nomineePhone)} icon={<Phone size={14} />} />
              </>
            ) : (
              <>
                <RRow label="Father's Name" value={fmtText(p.fatherName)} icon={<Users size={14} />} />
                <RRow label="Mother's Name" value={fmtText(p.motherName)} icon={<Users size={14} />} />
                {p.spouseName && <RRow label="Spouse's Name" value={fmtText(p.spouseName)} icon={<Heart size={14} className="text-pink-400" />} />}
                <div className="my-2 border-t border-dashed border-lime-200" />
                <RRow
                  label="Nominee Name"
                  value={
                    <>
                      {fmtText(p.nomineeName)}
                      {p.nomineeRelation && (
                        <span className="ml-2 inline-block text-[11px] text-purple-600 bg-purple-50 px-2 py-0.5 rounded-full font-medium border border-purple-100 align-middle">{p.nomineeRelation}</span>
                      )}
                    </>
                  }
                  icon={<Users size={14} />}
                />
                <RRow label="Nominee NID" value={fmtText(p.nomineeNid)} icon={<CreditCard size={14} />} />
                <RRow label="Nominee Phone" value={fmtText(p.nomineePhone)} icon={<Phone size={14} />} />
              </>
            )}
          </Card>

          {/* E. Address Information */}
          <Card title="Address" icon={<MapPin size={15} />} accent="from-rose-500 to-pink-600">
            {editing ? (
              <>
                <ERow label="Present Address" value={draft.presentAddress} onChange={(v) => set({ presentAddress: v })} icon={<Home size={14} />} wide />
                <ERow
                  label="Permanent Address"
                  value={draft.sameAsPresent ? draft.presentAddress : draft.permanentAddress}
                  onChange={(v) => set({ permanentAddress: v })}
                  icon={<Home size={14} />}
                  wide
                  disabled={draft.sameAsPresent === 'yes'}
                />
                <ERow label="Same as Present?" value={draft.sameAsPresent} onChange={(v) => set({ sameAsPresent: v })} input="checkbox" icon={<CheckCircle size={14} />} />
                <div className="my-1 border-t border-amber-100/70" />
                <ERow label="Division" value={draft.addressDivision} onChange={(v) => set({ addressDivision: v })} icon={<Home size={14} />} />
                <ERow label="District" value={draft.addressDistrict} onChange={(v) => set({ addressDistrict: v })} icon={<Home size={14} />} />
                <ERow label="Upazila" value={draft.addressUpazila} onChange={(v) => set({ addressUpazila: v })} icon={<Home size={14} />} />
                <ERow label="Union / Ward" value={draft.addressUnion} onChange={(v) => set({ addressUnion: v })} icon={<Home size={14} />} />
                <ERow label="Village" value={draft.addressVillage} onChange={(v) => set({ addressVillage: v })} icon={<Home size={14} />} />
              </>
            ) : (
              <>
                <RRow label="Present Address" value={fmtText(p.presentAddress)} icon={<Home size={14} />} wide />
                <RRow label="Permanent Address" value={p.addressSameAsPresent ? <span className="text-gray-400 italic">Present-এর মতো</span> : fmtText(p.permanentAddress)} icon={<Home size={14} />} wide />
                <div className="my-1 border-t border-gray-50" />
                <RRow label="Division" value={fmtText(p.addressDivision)} icon={<Home size={14} />} />
                <RRow label="District" value={fmtText(p.addressDistrict)} icon={<Home size={14} />} />
                <RRow label="Upazila" value={fmtText(p.addressUpazila)} icon={<Home size={14} />} />
                <RRow label="Union / Ward" value={fmtText(p.addressUnion)} icon={<Home size={14} />} />
                <RRow label="Village" value={fmtText(p.addressVillage)} icon={<Home size={14} />} />
                <RRow
                  label="Same as Present?"
                  value={
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      p.addressSameAsPresent ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-gray-50 text-gray-500 border border-gray-200'
                    }`}>
                      <span className="w-1.5 h-1.5 rounded-full bg-current" />
                      {p.addressSameAsPresent ? 'Yes' : 'No'}
                    </span>
                  }
                  icon={<CheckCircle size={14} />}
                />
              </>
            )}
          </Card>

        </div>
      </div>
    </div>
  );
};

export default SelfPersonalTab;
