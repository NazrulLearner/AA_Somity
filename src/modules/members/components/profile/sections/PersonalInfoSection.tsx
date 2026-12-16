// src/modules/members/components/profile/sections/PersonalInfoSection.tsx
// Admin view-এর Personal Info tab — নিজের SelfPersonalTab-এর same card design + in-place edit.
// • canEdit (admin) → normal + sensitive (NID / Nominee / Photo) field সব edit করা যায়
// • !canEdit → pure read-only display, কোনো Edit button নেই
// • Membership / Financial / Verification / System Metadata — system-managed, কখনো edit হয় না
import React, { useEffect, useState } from 'react';
import {
  User, Phone, Mail, Building2, Users, Star, Pencil, CreditCard, Heart,
  Briefcase, MapPin, Calendar, ShieldCheck, IdCard, Home, Banknote, Shield,
  CheckCircle, Clock, FileText, Trash2, Save, X, Lock, Camera,
} from 'lucide-react';
import { supabase } from '../../../../../services/supabase/client';
import type { MemberProfileFullData } from '../../../types/profile';
import { formatDateBD, formatDateTimeBD, getInitials, getRoleBadge, formatCurrency } from '../helpers';
import { memberService } from '../../../services/memberService';
import { useAuth } from '../../../../../app/providers/AuthProvider';
import type { Member } from '../../../types/member';

interface Props {
  data: MemberProfileFullData;
  isOwnProfile: boolean;
  /** admin role — true হলে normal + sensitive field in-place edit করা যাবে */
  canEdit?: boolean;
  onSaved?: () => void;
}

/* ─── Display helpers ─────────────────────────────────────────────── */
const NILL = <span className="text-gray-300">—</span>;
const fmtText = (v?: string | number | null) => (v !== undefined && v !== null && String(v).trim() ? String(v) : NILL);
const fmtDate = (v?: string) => (v ? formatDateBD(v) : NILL);
const fmtNum = (v?: number | null) => (v !== undefined && v !== null ? v.toLocaleString('en-US') : NILL);
const fmtCur = (v?: number | null) => (v !== undefined && v !== null ? formatCurrency(v) : NILL);

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];
const GENDER_BN: Record<string, string> = { male: 'পুরুষ', female: 'মহিলা', other: 'অন্যান্য' };
const GENDER_KEY_FROM_BN = (bn: string): 'male' | 'female' | 'other' =>
  GENDER_BN.male === bn ? 'male' : GENDER_BN.female === bn ? 'female' : 'other';

const isoToInputDate = (iso: string) => (iso ? iso.split('T')[0] : '');

/* ─── Card wrapper ───────────────────────────────────────────────── */
const SectionCard: React.FC<{
  title: string;
  icon: React.ReactNode;
  accentColor: string;
  children: React.ReactNode;
}> = ({ title, icon, accentColor, children }) => (
  <div className="bg-white rounded-xl border border-gray-100 overflow-hidden shadow-sm hover:shadow-md transition-shadow duration-300">
    <div className={`px-4 py-2 bg-gradient-to-r ${accentColor} flex items-center gap-2`}>
      <div className="w-6 h-6 rounded-lg bg-white/20 flex items-center justify-center text-white flex-shrink-0 backdrop-blur-sm">
        {icon}
      </div>
      <h3 className="font-semibold text-white text-[12px] tracking-wide">{title}</h3>
    </div>
    <div className="px-4 py-1">{children}</div>
  </div>
);

/* ─── Read-only row (Label : Value) ───────────────────────────────── */
const FieldRow: React.FC<{
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  wide?: boolean;
  muted?: boolean;
}> = ({ label, value, icon, badge, wide, muted }) => (
  <div className={`flex items-center gap-2 py-1.5 ${wide ? '' : 'border-b border-gray-50'} last:border-0`}>
    {icon && (
      <div className="flex-shrink-0 w-5 text-gray-300 flex items-center justify-center">{icon}</div>
    )}
    <div className="flex-shrink-0 w-full sm:w-40 lg:w-44">
      <span className="text-[10px] uppercase tracking-[.12em] text-gray-400 font-semibold leading-none block sm:hidden">
        {label}
      </span>
      <span className="hidden sm:block text-[11px] text-gray-500 font-medium leading-snug">{label}</span>
    </div>
    <div className="flex-1 min-w-0">
      <p className={`text-[12px] leading-snug break-words ${muted ? 'text-gray-400' : 'text-gray-800 font-medium'}`}>
        {value}
      </p>
    </div>
    {badge && <div className="flex-shrink-0 ml-auto">{badge}</div>}
  </div>
);

/* ─── Editable row — amber-tinted input (SelfPersonalTab-এর same design) ── */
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
        <select className={INPUT_CLS} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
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

/* ─── Subheader (styled, stray bare text-এর জায়গায়) ───────────────── */
const SubHeader: React.FC<{ text: string }> = ({ text }) => (
  <div className="mt-2 mb-0.5 text-[11px] uppercase tracking-wide text-purple-500 font-semibold flex items-center gap-1.5">
    <Lock size={11} />
    {text}
  </div>
);

/* ─── Badge helpers ────────────────────────────────────────────────── */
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

const BloodGroupBadge: React.FC<{ group: string }> = ({ group }) => (
  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 text-red-600 text-xs font-bold border border-red-100">
    <Heart size={11} className="-ml-0.5" />
    {group}
  </span>
);

const MembershipPill: React.FC<{ type: string }> = ({ type }) => (
  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-sky-50 text-sky-700 border border-sky-100">
    <Star size={10} />
    {type === 'regular' ? 'Regular Member' : 'Special Member'}
  </span>
);

const VerificationBadge: React.FC<{ status: string }> = ({ status }) => {
  const map: Record<string, { cls: string; label: string; icon: React.ReactNode }> = {
    verified:   { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Verified', icon: <CheckCircle size={10} /> },
    pending:    { cls: 'bg-amber-50 text-amber-700 border-amber-200',       label: 'Pending', icon: <Clock size={10} /> },
    unverified: { cls: 'bg-gray-50 text-gray-500 border-gray-200',          label: 'Unverified', icon: <Shield size={10} /> },
  };
  const s = map[status] || map.unverified;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${s.cls}`}>
      {s.icon}
      {s.label}
    </span>
  );
};

const BooleanBadge: React.FC<{ value: boolean | undefined }> = ({ value }) => (
  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${value ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-50 text-gray-500 border-gray-200'}`}>
    <span className="w-1.5 h-1.5 rounded-full bg-current" />
    {value ? 'Yes' : 'No'}
  </span>
);

/* ─── Edit state — normal + sensitive (admin) fields ──────────────── */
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
  nidNumber: string;
  nomineeName: string;
  nomineeRelation: string;
  nomineeNid: string;
  nomineePhone: string;
  nomineeAddress: string;
  nomineeDob: string;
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
  nidNumber: p.nidNumber || '',
  nomineeName: p.nomineeName || '',
  nomineeRelation: p.nomineeRelation || '',
  nomineeNid: p.nomineeNid || '',
  nomineePhone: p.nomineePhone || '',
  nomineeAddress: p.nomineeAddress || '',
  nomineeDob: isoToInputDate(p.nomineeDob || ''),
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

/* ─── Main component ─────────────────────────────────────────────── */
const PersonalInfoSection: React.FC<Props> = ({ data, isOwnProfile, canEdit = false, onSaved }) => {
  const p = data.personal;
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [draft, setDraft] = useState<EditState>(() => freshDraft(p));
  const [photoFile, setPhotoFile] = useState<File | null>(null);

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
          .select('name')
          .eq('user_id', uid)
          .maybeSingle();
        if (data) {
          setEditedByName((data.name || ''));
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
    setPhotoFile(null);
    setEditing(true);
    setMessage(null);
  };

  const cancelEdit = () => {
    setEditing(false);
    setPhotoFile(null);
    setMessage(null);
  };

  /** Save — Firestore-এ real write (normal + sensitive + photo).
   * • Membership / role / financial এটা touch করা হয় না (system-managed)
   * • nominee subdocument-এ address/dateOfBirth Member type-এ নেই → scoped cast,
   *   share field ঠিক রাখা হয় যাতে Firestore replace-এ wipe না হয় */
  const handleSave = async () => {
    if (!draft.firstName.trim()) { setMessage({ ok: false, text: 'প্রথম নাম আবশ্যক।' }); return; }
    if (!draft.lastName.trim()) { setMessage({ ok: false, text: 'উপনাম (শেষ নাম) আবশ্যক।' }); return; }
    if (!draft.phone.trim()) { setMessage({ ok: false, text: 'মোবাইল নম্বর অবশ্যই দিতে হবে।' }); return; }
    if (draft.dob && new Date(draft.dob) > new Date()) { setMessage({ ok: false, text: 'জন্ম তারিখ ভবিষ্যতের হতে পারে না।' }); return; }
    const em = draft.email.trim();
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { setMessage({ ok: false, text: 'ইমেইল ফরম্যাট সঠিক নয়।' }); return; }

    setSaving(true);
    try {
      // All nominee sub-fields always sent ('' = clear in DB) so emptying
      // a field in this form really removes it, not just hides it.
      const nominee: any = {
        name: draft.nomineeName.trim(),
        relation: draft.nomineeRelation.trim(),
        nid: draft.nomineeNid.trim(),
        phone: draft.nomineePhone.trim(),
        address: draft.nomineeAddress.trim(),
        dateOfBirth: draft.nomineeDob,
      };
      if (p.nomineeShare !== undefined && p.nomineeShare !== null) nominee.share = p.nomineeShare;

      const updateData: any = {
        firstName: draft.firstName.trim(),
        middleName: draft.middleName.trim() || undefined,
        lastName: draft.lastName.trim(),
        fullName: [draft.firstName, draft.middleName, draft.lastName].map(s => s.trim()).filter(Boolean).join(' '),
        phone: draft.phone.trim(),
        alternatePhone: draft.alternatePhone.trim(), // '' clears it in DB
        email: em || undefined,
        dateOfBirth: draft.dob,
        // Empty gender select = not recorded (null), never silently 'other'.
        gender: draft.genderBn ? GENDER_KEY_FROM_BN(draft.genderBn) : null,
        bloodGroup: draft.bloodGroup, // '' clears
        occupation: draft.occupation.trim(), // '' clears
        fatherName: draft.fatherName.trim(),
        motherName: draft.motherName.trim(),
        spouseName: draft.spouseName.trim() || undefined,
        nidNumber: draft.nidNumber.trim() || undefined,
        nominee,
        address: {
          country: draft.addressCountry.trim() || 'Bangladesh',
          division: draft.addressDivision.trim(),
          district: draft.addressDistrict.trim(),
          upazila: draft.addressUpazila.trim(),
          union: draft.addressUnion.trim(),
          village: draft.addressVillage.trim(),
          presentAddress: draft.presentAddress.trim(),
          permanentAddress: draft.sameAsPresent ? '' : draft.permanentAddress.trim(),
          sameAsPresent: draft.sameAsPresent === 'yes',
        },
      };
      await memberService.updateMember(data.memberId, updateData);
      if (photoFile) {
        await memberService.updateMemberPhoto(data.memberId, photoFile, user?.uid || 'system');
      }
      setEditing(false);
      setPhotoFile(null);
      setMessage({ ok: true, text: '✅ সদস্যের তথ্য Firestore-এ আপডেট হয়েছে।' });
      onSaved?.();
    } catch (err: any) {
      console.error('Admin profile save failed:', err);
      setMessage({ ok: false, text: err?.message || 'Save করা যায়নি। আবার চেষ্টা করুন।' });
    } finally {
      setSaving(false);
    }
  };

  const initials = getInitials(p.fullName);
  const roleBadge = getRoleBadge(p.role || 'member');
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
      {canEdit && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-gray-800 mr-auto">সদস্য তথ্য</h2>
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
      )}

      {editing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-[12px] text-amber-800 shadow-sm">
          <span className="font-semibold">Edit mode</span> — নিচের amber-colored input-গুলোতে সদস্যের তথ্য পরিবর্তন করুন।
          Save দিলে Firestore-এ আপডেট হবে। Membership, Financial ও Verification field system-managed, তাই এগুলো edit করা যাবে না।
          Admin হিসেবে আপনি sensitive field (NID / Nominee / Photo) এও পরিবর্তন করতে পারবেন।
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

      {/* ═══ NAME BANNER ═══ */}
      <div className="bg-white rounded-xl border border-gray-100 p-4 shadow-sm relative overflow-hidden">
        <div className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 rounded-full bg-emerald-50/60 blur-2xl" />
        <div className="pointer-events-none absolute right-20 bottom-0 h-24 w-24 rounded-full bg-blue-50/60 blur-xl" />

        <div className="relative flex items-center gap-3">
          <div className="flex-shrink-0">
            {p.photoUrl ? (
              <img src={p.photoUrl} alt={p.fullName} className="w-14 h-14 rounded-xl object-cover ring-4 ring-emerald-50 shadow-md" />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center text-white text-base font-bold shadow-md ring-4 ring-emerald-50">
                {initials}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-gray-900 truncate">{p.fullName}</h2>
              {isOwnProfile && (
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-gray-400 bg-gray-50 px-2 py-0.5 rounded-full border border-gray-100">
                  Your Profile
                </span>
              )}
            </div>
            {p.fullNameEn && <p className="text-sm text-gray-400 mt-0.5 font-light">{p.fullNameEn}</p>}
            <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
              <MembershipPill type={p.membershipType} />
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                style={{ background: roleBadge.class.split(' ')[0], color: roleBadge.class.split(' ')[1], borderColor: roleBadge.class.split(' ')[2] }}>
                {roleBadge.label}
              </span>
              {p.gender && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-sky-50 text-sky-700 border border-sky-100">
                  {p.gender === GENDER_BN.male ? '♂' : p.gender === GENDER_BN.female ? '♀' : '⚥'} {p.gender}
                </span>
              )}
              {p.bloodGroup && <BloodGroupBadge group={p.bloodGroup} />}
            </div>
          </div>
        </div>
      </div>

      {/* ═══ GRID LAYOUT ═══ */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.5fr] gap-3">

        {/* ───── LEFT COLUMN ───── */}
        <div className="space-y-3">

          {/* A. Personal Information */}
          <SectionCard title="Personal Information" icon={<User size={15} />} accentColor="from-emerald-600 to-teal-700">
            {editing ? (
              <>
                <div className="flex items-center gap-2 py-1.5 border-b border-amber-100/70">
                  <div className="flex-shrink-0 w-full sm:w-36 lg:w-40 text-[11px] text-amber-700 font-medium">Member ID</div>
                  <span className="flex-1 font-mono text-xs bg-amber-50 px-2 py-0.5 rounded text-amber-700 border border-amber-200">{p.memberId}</span>
                </div>
                <ERow label="Full Name (Auto)" value={[draft.firstName, draft.middleName, draft.lastName].map(s => s.trim()).filter(Boolean).join(' ')} onChange={() => {}} disabled icon={<User size={14} />} />
                <ERow label="First Name *" value={draft.firstName} onChange={(v) => set({ firstName: v })} icon={<User size={14} />} />
                <ERow label="Middle Name" value={draft.middleName} onChange={(v) => set({ middleName: v })} icon={<User size={14} />} />
                <ERow label="Last Name *" value={draft.lastName} onChange={(v) => set({ lastName: v })} icon={<User size={14} />} />
                <ERow label="National ID (NID)" value={draft.nidNumber} onChange={(v) => set({ nidNumber: v })} icon={<CreditCard size={14} />} placeholder="NID নম্বর" />
                <ERow label="Date of Birth" value={draft.dob} onChange={(v) => set({ dob: v })} input="date" icon={<Calendar size={14} />} />
                <ERow label="Gender" value={draft.genderBn} onChange={(v) => set({ genderBn: v })} input="select" options={Object.values(GENDER_BN)} icon={<User size={14} />} />
                <ERow label="Blood Group" value={draft.bloodGroup} onChange={(v) => set({ bloodGroup: v })} input="select" options={BLOOD_GROUPS} icon={<Heart size={14} />} />
                <ERow label="Occupation" value={draft.occupation} onChange={(v) => set({ occupation: v })} icon={<Briefcase size={14} />} />
                <div className={`flex items-center gap-2 py-1 ${'border-b border-amber-100/70'}`}>
                  <div className="flex-shrink-0 w-5 text-amber-300 flex items-center justify-center"><Camera size={14} /></div>
                  <div className="flex-shrink-0 w-full sm:w-36 lg:w-40 text-[11px] text-amber-700 font-medium">Photo</div>
                  <div className="flex-1 min-w-0">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                      className="text-[12px] text-gray-600 file:mr-2 file:rounded-lg file:border-0 file:bg-amber-100 file:px-2 file:py-1 file:text-[11px] file:font-semibold file:text-amber-700"
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                <FieldRow
                  label="Member ID"
                  value={<span className="font-mono text-xs bg-gray-50 px-2 py-0.5 rounded text-gray-600 border border-gray-100">{p.memberId}</span>}
                  icon={<IdCard size={14} />}
                />
                <FieldRow label="Full Name" value={fmtText(p.fullName)} icon={<User size={14} />} />
                <FieldRow label="First Name" value={fmtText(p.firstName)} icon={<User size={14} />} />
                <FieldRow label="Middle Name" value={fmtText(p.middleName)} icon={<User size={14} />} />
                <FieldRow label="Last Name" value={fmtText(p.lastName)} icon={<User size={14} />} />
                <FieldRow label="National ID (NID)" value={p.nidNumber ? <span className="font-mono">{p.nidNumber}</span> : NILL} icon={<CreditCard size={14} />} />
                <FieldRow label="Date of Birth" value={fmtDate(p.dob)} icon={<Calendar size={14} />} />
                <FieldRow label="Gender" value={genderDisplay} icon={<User size={14} />} />
                <FieldRow label="Blood Group" value={p.bloodGroup ? <BloodGroupBadge group={p.bloodGroup} /> : NILL} icon={<Heart size={14} className="text-red-400" />} />
                <FieldRow label="Occupation" value={fmtText(p.occupation)} icon={<Briefcase size={14} />} />
              </>
            )}
          </SectionCard>

          {/* F. Membership Details — system-managed */}
          <SectionCard title="Membership Details" icon={<ShieldCheck size={15} />} accentColor="from-indigo-600 to-blue-700">
            {editing && sysNote}
            <FieldRow label="Date of Joining" value={fmtDate(p.joinDate)} icon={<Calendar size={14} />} />
            <FieldRow label="Reference Member ID" value={fmtText(p.referenceMemberId)} icon={<IdCard size={14} />} />
            <FieldRow label="Position" value={fmtText(p.position)} icon={<Building2 size={14} />} />
            <FieldRow
              label="Role"
              value={
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${roleBadge.class}`}>
                  {roleBadge.label}
                </span>
              }
              icon={<ShieldCheck size={14} />}
            />
            <FieldRow label="Membership Status" value={<StatusBadge status={p.status} />} icon={<Shield size={14} />} />
            <FieldRow label="Share Count" value={fmtNum(p.shareCount)} icon={<Banknote size={14} />} />
            <FieldRow label="Fee Per Share" value={fmtCur(p.perShareFee)} icon={<Banknote size={14} />} />
            <FieldRow label="Monthly Fee" value={fmtCur(p.monthlyFee)} icon={<Banknote size={14} />} />
            <FieldRow label="Total Share Value" value={fmtCur(p.totalShareValue)} icon={<Banknote size={14} />} />
          </SectionCard>

          {/* G. Financial Details — system-managed */}
          <SectionCard title="Financial Details" icon={<Banknote size={15} />} accentColor="from-amber-600 to-orange-700">
            {editing && sysNote}
            <FieldRow label="Total Savings" value={fmtCur(p.totalSavings)} icon={<Banknote size={14} />} />
            <FieldRow label="Total Fees Paid" value={fmtCur(p.totalFeesPaid)} icon={<Banknote size={14} />} />
            <FieldRow label="Pending Months" value={fmtNum(p.totalPendingMonths)} icon={<Calendar size={14} />} />
            <FieldRow label="Monthly Due" value={fmtCur(p.monthlyDueAmount)} icon={<Banknote size={14} />} />
            <FieldRow label="Total Pending Amount" value={fmtCur(p.totalPendingAmount)} icon={<Banknote size={14} />} />
            <FieldRow label="Has Active Loan?" value={<BooleanBadge value={p.isLoanActive} />} icon={<CheckCircle size={14} />} />
            {p.isLoanActive && (
              <>
                <FieldRow label="Active Loan Balance" value={fmtCur(p.activeLoanBalance)} icon={<Banknote size={14} />} />
                <FieldRow label="Current Loan Balance" value={fmtCur(p.currentLoanBalance)} icon={<Banknote size={14} />} />
                <FieldRow label="Due Amount" value={fmtCur(p.dueAmount)} icon={<Banknote size={14} />} />
                <FieldRow label="Total Loan Paid" value={fmtCur(p.totalLoanPaid)} icon={<Banknote size={14} />} />
                <FieldRow label="Last Loan Amount" value={fmtCur(p.lastLoanAmount)} icon={<Banknote size={14} />} />
                <FieldRow label="Last Loan Date" value={fmtDate(p.lastLoanDate)} icon={<Calendar size={14} />} />
              </>
            )}
            <FieldRow label="Last Fee Paid Month" value={fmtText(p.lastFeePaidMonth)} icon={<Calendar size={14} />} />
            <FieldRow label="Last Fee Paid Year" value={fmtText(p.lastFeePaidYear)} icon={<Calendar size={14} />} />
            <FieldRow label="Last Fee Receipt ID" value={fmtText(p.lastFeeReceiptId)} icon={<FileText size={14} />} />
          </SectionCard>

          {/* I. System Metadata — system-managed */}
          <SectionCard title="System Metadata" icon={<FileText size={15} />} accentColor="from-gray-600 to-slate-700">
            {editing && sysNote}
            <FieldRow label="Firebase UID" value={fmtText(p.uid)} icon={<IdCard size={14} />} />
            <FieldRow label="Created At" value={fmtDate(p.createdAt)} icon={<Calendar size={14} />} />
            <FieldRow label="Created By" value={fmtText(p.createdBy)} icon={<User size={14} />} />
            <FieldRow label="Last Updated" value={fmtDate(p.updatedAt)} icon={<Clock size={14} />} />
            <FieldRow label="Deleted At" value={fmtDate(p.deletedAt)} muted icon={<Trash2 size={14} />} />
            <FieldRow label="Deleted By" value={fmtText(p.deletedBy)} muted icon={<User size={14} />} />
            <FieldRow label="Is Deleted?" value={<BooleanBadge value={p.isDeleted} />} muted icon={<Trash2 size={14} />} />
          </SectionCard>

        </div>

        {/* ───── RIGHT COLUMN ───── */}
        <div className="space-y-3">

          {/* B. Contact Information */}
          <SectionCard title="Contact Information" icon={<Phone size={15} />} accentColor="from-sky-600 to-blue-700">
            {editing ? (
              <>
                <ERow label="Primary Mobile" value={draft.phone} onChange={(v) => set({ phone: v })} icon={<Phone size={14} />} />
                <ERow label="Alternate Mobile" value={draft.alternatePhone} onChange={(v) => set({ alternatePhone: v })} icon={<Phone size={14} />} />
                <ERow label="Email" value={draft.email} onChange={(v) => set({ email: v })} icon={<Mail size={14} />} />
              </>
            ) : (
              <>
                <FieldRow
                  label="Primary Mobile"
                  value={<a href={`tel:${p.phone}`} className="text-sky-700 hover:text-sky-800 hover:underline font-semibold">{p.phone}</a>}
                  icon={<Phone size={14} />}
                  badge={<span className="text-[10px] text-sky-600 bg-sky-50 px-2 py-0.5 rounded-full font-semibold border border-sky-100">Primary</span>}
                />
                {p.alternatePhone && (
                  <FieldRow
                    label="Alternate Mobile"
                    value={<a href={`tel:${p.alternatePhone}`} className="text-gray-700 hover:text-sky-700 hover:underline">{p.alternatePhone}</a>}
                    icon={<Phone size={14} />}
                    badge={<span className="text-[10px] text-gray-600 bg-gray-50 px-2 py-0.5 rounded-full font-semibold border border-gray-100">Alt</span>}
                  />
                )}
                <FieldRow
                  label="Email"
                  value={p.email ? <a href={`mailto:${p.email}`} className="text-sky-700 hover:text-sky-800 hover:underline break-all">{p.email}</a> : NILL}
                  icon={<Mail size={14} />}
                />
              </>
            )}
          </SectionCard>

          {/* C. Family & Nominee */}
          <SectionCard title="Family & Nominee" icon={<Users size={15} />} accentColor="from-purple-600 to-violet-700">
            {editing ? (
              <>
                <ERow label="Father's Name" value={draft.fatherName} onChange={(v) => set({ fatherName: v })} icon={<Users size={14} />} />
                <ERow label="Mother's Name" value={draft.motherName} onChange={(v) => set({ motherName: v })} icon={<Users size={14} />} />
                <ERow label="Spouse's Name" value={draft.spouseName} onChange={(v) => set({ spouseName: v })} icon={<Heart size={14} />} />
                <SubHeader text="Nominee Information" />
                <ERow label="Nominee Name" value={draft.nomineeName} onChange={(v) => set({ nomineeName: v })} icon={<Users size={14} />} />
                <ERow label="Nominee Relation" value={draft.nomineeRelation} onChange={(v) => set({ nomineeRelation: v })} icon={<Users size={14} />} />
                <ERow label="Nominee NID" value={draft.nomineeNid} onChange={(v) => set({ nomineeNid: v })} icon={<CreditCard size={14} />} />
                <ERow label="Nominee Phone" value={draft.nomineePhone} onChange={(v) => set({ nomineePhone: v })} icon={<Phone size={14} />} />
                <ERow label="Nominee Address" value={draft.nomineeAddress} onChange={(v) => set({ nomineeAddress: v })} icon={<MapPin size={14} />} wide />
                <ERow label="Nominee DOB" value={draft.nomineeDob} onChange={(v) => set({ nomineeDob: v })} input="date" icon={<Calendar size={14} />} />
              </>
            ) : (
              <>
                <FieldRow label="Father's Name" value={fmtText(p.fatherName)} icon={<Users size={14} />} />
                <FieldRow label="Mother's Name" value={fmtText(p.motherName)} icon={<Users size={14} />} />
                {p.spouseName && (
                  <FieldRow label="Spouse's Name" value={fmtText(p.spouseName)} icon={<Heart size={14} className="text-pink-400" />} />
                )}
                <SubHeader text="Nominee Information" />
                <FieldRow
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
                <FieldRow label="Nominee NID" value={fmtText(p.nomineeNid)} icon={<CreditCard size={14} />} />
                <FieldRow label="Nominee Phone" value={fmtText(p.nomineePhone)} icon={<Phone size={14} />} />
                <FieldRow label="Nominee Address" value={fmtText(p.nomineeAddress)} wide icon={<MapPin size={14} />} />
                <FieldRow label="Nominee DOB" value={fmtDate(p.nomineeDob)} icon={<Calendar size={14} />} />
                <FieldRow
                  label="Nominee Share %"
                  value={p.nomineeShare !== undefined && p.nomineeShare !== null ? `${p.nomineeShare}%` : NILL}
                  icon={<Star size={14} />}
                />
              </>
            )}
          </SectionCard>

          {/* E. Address Information */}
          <SectionCard title="Address" icon={<MapPin size={15} />} accentColor="from-rose-500 to-pink-600">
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
                <FieldRow label="Present Address" value={fmtText(p.presentAddress)} wide icon={<Home size={14} />} />
                <FieldRow
                  label="Permanent Address"
                  value={p.addressSameAsPresent ? <span className="text-gray-400 italic">Present-এর মতো</span> : fmtText(p.permanentAddress)}
                  wide
                  icon={<Home size={14} />}
                />
                <div className="my-1 border-t border-gray-50" />
                <FieldRow label="Country" value={fmtText(p.addressCountry)} icon={<Home size={14} />} />
                <FieldRow label="Division" value={fmtText(p.addressDivision)} icon={<Home size={14} />} />
                <FieldRow label="District" value={fmtText(p.addressDistrict)} icon={<Home size={14} />} />
                <FieldRow label="Upazila" value={fmtText(p.addressUpazila)} icon={<Home size={14} />} />
                <FieldRow label="Union / Ward" value={fmtText(p.addressUnion)} icon={<Home size={14} />} />
                <FieldRow label="Village" value={fmtText(p.addressVillage)} icon={<Home size={14} />} />
                <FieldRow label="Same as Present?" value={<BooleanBadge value={p.addressSameAsPresent} />} icon={<CheckCircle size={14} />} />
              </>
            )}
          </SectionCard>

          {/* H. Verification — system-managed */}
          <SectionCard title="Verification" icon={<ShieldCheck size={15} />} accentColor="from-green-600 to-emerald-700">
            {editing && sysNote}
            <FieldRow label="Verification Status" value={p.verificationStatus ? <VerificationBadge status={p.verificationStatus} /> : NILL} icon={<ShieldCheck size={14} />} />
            <FieldRow label="Verified At" value={fmtDate(p.verifiedAt)} icon={<Calendar size={14} />} />
            <FieldRow label="Verified By" value={fmtText(p.verifiedBy)} icon={<User size={14} />} />
          </SectionCard>

        </div>
      </div>
    </div>
  );
};

export default PersonalInfoSection;
