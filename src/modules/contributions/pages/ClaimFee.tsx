// src/modules/contributions/pages/ClaimFee.tsx
// Member: "আমি ফি দিয়েছি" — ৩ ধাপের claim form  (route: /contributions/claim)
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../../app/providers/AuthProvider';
import { claimService, type ClaimPayInfo } from '../services/claimService';
import { contributionPermissions } from '../permissions';
import {
  ClaimMonthStep, ClaimPaymentStep, ClaimReviewStep, ClaimStepper, ClaimSuccess, ClaimSummaryAside,
} from '../components/claim';
import type { ClaimableMonth, ClaimFormValues, FeeClaim } from '../types/claims';
import { CLAIM_FORM_INITIAL } from '../types/claims';
import { PAY_INFO_MISSING_BN, isMobileWallet, validateClaimPayment } from '../utils/claimHelpers';

const ClaimFee: React.FC = () => {
  const navigate = useNavigate();
  const { userData } = useAuth();
  const memberId: string = userData?.memberId ?? '';

  const [step, setStep] = useState(1);
  const [months, setMonths] = useState<ClaimableMonth[]>([]);
  const [loading, setLoading] = useState(true);
  const [memberName, setMemberName] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [values, setValues] = useState<ClaimFormValues>(CLAIM_FORM_INITIAL);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [payInfo, setPayInfo] = useState<ClaimPayInfo | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [created, setCreated] = useState<FeeClaim | null>(null);

  const allowed = !!userData && contributionPermissions.canClaimContribution.includes(userData.role);

  const load = async () => {
    if (!memberId) return;
    setLoading(true);
    try {
      const info = await claimService.getMemberFeeInfo(memberId);
      setMemberName(info.memberName);
      const [list, info2] = await Promise.all([
        claimService.getClaimableMonths(memberId, info.monthlyFee),
        claimService.getClaimPayInfo().catch(() => ({
          walletAccounts: { bikash: '', nogod: '', rocket: '' }, somityBank: null, collectors: [],
        })),
      ]);
      setPayInfo(info2);
      setMonths(list);
      setSelected(new Set(list.filter((m) => m.kind === 'due').map((m) => m.key))); // বকেয়া মাস আগে থেকে বাছাই
    } catch {
      toast.error('মাসের তালিকা লোড করতে সমস্যা হয়েছে');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [memberId]);

  const chosen = useMemo(() => months.filter((m) => selected.has(m.key) && m.kind !== 'claimed'), [months, selected]);
  const total = chosen.reduce((s, m) => s + m.amount, 0);
  const monthsText = chosen.length ? chosen.map((m) => m.monthBn).join(', ') : 'কোনো মাস বাছাই হয়নি';

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });

  const patch = (p: Partial<ClaimFormValues>) => {
    setValues((v) => ({ ...v, ...p }));
    setErrors({});
  };

  // Pay-to তথ্য Settings-এ না থাকলে ওই পদ্ধতিতে দাবি জমা বন্ধ (ভুয়া নম্বর নয়)
  const payInfoError = (): string | null => {
    if (!payInfo) return 'তথ্য লোড হচ্ছে, একটু অপেক্ষা করুন';
    if (isMobileWallet(values.method) && !payInfo.walletAccounts[values.method as 'bikash' | 'nogod' | 'rocket']) {
      return PAY_INFO_MISSING_BN;
    }
    if (values.method === 'bank' && !payInfo.somityBank) return PAY_INFO_MISSING_BN;
    if (values.method === 'cash' && !payInfo.collectors.some((c) => c.name === values.collectorName)) {
      return 'Settings-এর তালিকা থেকে কালেক্টর বাছাই করুন';
    }
    return null;
  };

  const next = () => {
    if (step === 1 && total === 0) return toast.error('অন্তত একটি মাস বাছাই করুন');
    if (step === 2) {
      const e = validateClaimPayment(values);
      setErrors(e);
      if (Object.keys(e).length) return toast.error('তথ্যে ভুল আছে, লাল চিহ্নিত ঘর দেখুন');
      const payErr = payInfoError();
      if (payErr) return toast.error(payErr);
    }
    setStep((s) => s + 1);
  };

  const submit = async () => {
    const payErr = payInfoError();
    if (payErr) return toast.error(payErr);
    setSubmitting(true);
    try {
      const claim = await claimService.submitClaim({
        memberId, memberName,
        months: chosen.map((m) => ({ month: m.month, year: m.year, amount: m.amount })),
        totalAmount: total,
        method: values.method,
        transactionRef: values.transactionRef || undefined,
        senderNumber: values.senderNumber || undefined,
        bankName: values.bankName || undefined,
        collectorName: values.collectorName || undefined,
        paymentDate: values.paymentDate,
        proofFile,
        note: values.note || undefined,
      });
      setCreated(claim);
      setStep(4);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'দাবি জমা দিতে সমস্যা হয়েছে');
    } finally {
      setSubmitting(false);
    }
  };

  const restart = () => {
    setCreated(null); setStep(1); setValues(CLAIM_FORM_INITIAL); setAgreed(false); setProofFile(null); load();
  };

  if (!allowed) {
    return <div className="p-8 text-center text-gray-600">এই পেজ শুধু সদস্যদের জন্য।</div>;
  }

  const nextDisabled = (step === 1 && total === 0) || (step === 3 && !agreed) || submitting;

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-green-50/30 px-4 py-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center gap-4">
          <button onClick={() => navigate(-1)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 font-semibold text-gray-900 hover:bg-gray-50">
            <ArrowLeft size={18} /> পিছনে
          </button>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">ফি দাবি জমা দিন</h1>
            <p className="text-sm text-gray-500">টাকা পাঠিয়ে থাকলে এখানে জানান। অ্যাডমিন যাচাই করলে রসিদ পাবেন।</p>
          </div>
        </div>

        {step <= 3 && <ClaimStepper step={step} />}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {step === 1 && <ClaimMonthStep months={months} loading={loading} selected={selected} onToggle={toggle} />}
            {step === 2 && <ClaimPaymentStep values={values} errors={errors} total={total} payInfo={payInfo} proofFile={proofFile} onProofFile={setProofFile} onChange={patch} />}
            {step === 3 && <ClaimReviewStep values={values} monthsText={monthsText} total={total} agreed={agreed} onAgree={setAgreed} />}
            {step === 4 && created && (
              <ClaimSuccess claim={created} monthsText={monthsText}
                onViewClaims={() => navigate('/my-profile')} onAnother={restart} />
            )}

            {step <= 3 && (
              <div className="flex justify-between gap-3">
                <button onClick={() => setStep((s) => Math.max(1, s - 1))}
                  className={`min-h-[48px] rounded-xl border border-gray-300 bg-white px-6 font-semibold text-gray-900 hover:bg-gray-50 ${step === 1 ? 'invisible' : ''}`}>
                  পিছনে
                </button>
                <button onClick={step === 3 ? submit : next} disabled={nextDisabled}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-green-600 px-6 font-semibold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600">
                  {submitting && <Loader2 size={16} className="animate-spin" />}
                  {step === 3 ? 'দাবি জমা দিন' : 'পরবর্তী ধাপ'}
                </button>
              </div>
            )}
          </div>
          <ClaimSummaryAside memberName={memberName || 'সদস্য'} memberId={memberId} monthsText={monthsText} total={total} />
        </div>
      </div>
    </div>
  );
};

export default ClaimFee;
