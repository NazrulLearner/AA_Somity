// src/modules/contributions/pages/ContributionEntry.tsx

import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../../services/supabase/client';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Save, X, Loader2, Hash, FileText, UserCheck, Calendar } from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useSomitySettings } from '../../../app/context/SomitySettingsProvider';
import { memberService } from '../../members/services/memberService';
import { memberDueService } from '../services/memberDueService';
import { feesService } from '../services/contributionService';
import { toast } from 'sonner';
import { contributionPermissions } from '../permissions';

// Utilities
import {
  calculatePaymentMonths,
  calculateTotalAmount,
  parseFiscalYearStart,
  generateReceiptId,
} from '../../../utils/calculations/contributionCalculator';

// Validator
import { validateContributionEntry } from '../../../utils/validators/contributionValidator';

// Components
import MemberSearchCard from '../components/MemberSearchCard';
import type { SimpleMember as MemberCardSimpleMember } from '../components/MemberSearchCard';
import ContributionStatusCard from '../components/ContributionStatusCard';
import PaymentMethodSelector from '../components/PaymentMethodSelector';
import MonthSelector from '../components/MonthSelector';
import ContributionSummary from '../components/ContributionSummary';
import CollectorSelect from '../components/CollectorSelect';
import BankAccountSelector from '../components/BankAccountSelector';

import type { CollectorAssignment } from '../../../types';

// Use the correct hook from settings module
import { useBankAccountsForSettings } from '../../settings/hooks/useBankAccountsForSettings';

// Types
interface SimpleMember extends MemberCardSimpleMember {
  dateOfJoin: string;
  status?: string;
}

interface FeeStatus {
  startMonth: string;
  startYear: number;
  totalMonths: number;
  paidMonths: { month: string; year: number }[];
  paidCount: number;
  lastPaidMonth: string;
  lastPaidYear: number;
  nextDueMonth: string;
  nextDueYear: number;
  dueMonths: { month: string; year: number }[];
  totalDue: number;
  monthlyFee: number;
}

type PayType = 'cash' | 'bank' | 'bikash' | 'nogod' | 'rocket' | 'other';
type CollectionStatusType = 'collected' | 'deposited' | 'transferred';

interface FormData {
  paymentDate: string;
  payType: PayType;
  collectionStatus: CollectionStatusType;
  bankName: string;
  bankAccountId: string;
  bankAccountName: string;
  bankReference: string;
  depositDate: string;
  depositorName: string;
  depositorId: string;
  referenceNo: string;
  remarks: string;
  numberOfMonths: number;
  startMonth: string;
  startYear: number;
  calculatedMonths: { month: string; year: number; amount: number }[];
  totalAmount: number;
}

const INITIAL_FORM_DATA: FormData = {
  paymentDate: new Date().toISOString().split('T')[0],
  payType: 'cash',
  collectionStatus: 'collected',
  bankName: '',
  bankAccountId: '',
  bankAccountName: '',
  bankReference: '',
  depositDate: new Date().toISOString().split('T')[0],
  depositorName: '',
  depositorId: '',
  referenceNo: '',
  remarks: '',
  numberOfMonths: 1,
  startMonth: '',
  startYear: new Date().getFullYear(),
  calculatedMonths: [],
  totalAmount: 0,
};

const ContributionEntry: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, userData, currentMember } = useAuth();
  const { settings } = useSomitySettings();

  const { accounts: somityBankAccounts, loading: somityBankLoading } = useBankAccountsForSettings('somity');
  const { accounts: collectorBankAccounts, loading: collectorBankLoading } = useBankAccountsForSettings('collector');

  const [members, setMembers] = useState<SimpleMember[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMember, setSelectedMember] = useState<SimpleMember | null>(null);
  const [feeStatus, setFeeStatus] = useState<FeeStatus | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showMemberList, setShowMemberList] = useState(false);
  const [generatedReceiptId, setGeneratedReceiptId] = useState('');
  const [selectedCollectorId, setSelectedCollectorId] = useState<string>('');
  const [showDepositorList, setShowDepositorList] = useState(false);
  const [formData, setFormData] = useState<FormData>(INITIAL_FORM_DATA);

  const collectionSettings = settings?.collection;
  const allowedPaymentMethods = collectionSettings?.allowedPaymentMethods || ['cash', 'bank', 'bikash', 'nogod', 'rocket'];
  const autoGenerateReceipt = collectionSettings?.autoGenerateReceipt ?? true;
  const receiptPrefix = collectionSettings?.receiptPrefix || 'RCPT-';
  const receiptFooter = collectionSettings?.receiptFooter || '';
  
  const collectorSettings = settings?.collection?.collectorSettings;
  const collectorEnabled = collectorSettings?.enabled ?? false;
  const activeCollectors: CollectorAssignment[] = collectorSettings?.collectors?.filter((c: CollectorAssignment) => c.isActive) || [];
  const selectedCollector = activeCollectors.find(c => c.id === selectedCollectorId);
  // Money deposited straight into a somity bank account does not need a collector
  const collectorRequired = collectorEnabled && formData.collectionStatus !== 'deposited';

  const activeSomityAccounts = somityBankAccounts.filter(acc => acc.isActive);
  const activeCollectorAccounts = collectorBankAccounts.filter(acc => acc.isActive);

  const bankAccountsForSelection = useMemo(() => {
    if (formData.payType === 'bank' && formData.collectionStatus === 'collected') {
      return activeCollectorAccounts;
    }
    if (formData.collectionStatus === 'deposited') {
      return activeSomityAccounts;
    }
    return [];
  }, [formData.payType, formData.collectionStatus, activeSomityAccounts, activeCollectorAccounts]);

  const bankAccountContextLabel =
    formData.payType === 'bank' && formData.collectionStatus === 'collected'
      ? 'কালেক্টরের ব্যাংক অ্যাকাউন্ট'
      : 'সোমিটি ব্যাংক অ্যাকাউন্ট';

  const isLoadingBankAccounts = somityBankLoading || collectorBankLoading;

  const { startMonth: somityStartMonth, startYear: somityStartYear } = parseFiscalYearStart(
    settings?.financial?.fiscalYearStart || 'July-2021'
  );

  const currentYear = new Date().getFullYear();
  const shouldShowBankDepositFields = formData.payType === 'bank' && formData.collectionStatus === 'deposited';
  const depositorSearch = formData.depositorName.trim().toLowerCase();
  const filteredDepositors = depositorSearch
    ? members
        .filter(member =>
          member.fullName.toLowerCase().includes(depositorSearch) ||
          member.memberId.toLowerCase().includes(depositorSearch)
        )
        .slice(0, 8)
    : members.slice(0, 8);

  useEffect(() => {
    loadMembers();
  }, []);

  useEffect(() => {
    if (autoGenerateReceipt && selectedMember) {
      setGeneratedReceiptId(generateReceiptId(receiptPrefix));
    } else {
      setGeneratedReceiptId('');
    }
  }, [autoGenerateReceipt, selectedMember, receiptPrefix]);

  useEffect(() => {
    if (formData.startMonth && formData.startYear && formData.numberOfMonths > 0 && selectedMember) {
      const months = calculatePaymentMonths(
        formData.startMonth,
        formData.startYear,
        formData.numberOfMonths,
        selectedMember.monthlyFee
      );
      const total = calculateTotalAmount(months);
      setFormData(prev => ({ ...prev, calculatedMonths: months, totalAmount: total }));
    }
  }, [formData.numberOfMonths, formData.startMonth, formData.startYear, selectedMember]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.member-search-area')) {
        setShowMemberList(false);
      }
      if (!target.closest('.depositor-search-area')) {
        setShowDepositorList(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadMembers = async () => {
    try {
      const membersData = await memberService.getSimpleMembers();
      // Fee = shares x amount per share (same rule as claims and dues)
      const { data: settingsData, error: settingsError } = await supabase
        .from('somity_settings')
        .select('fee')
        .eq('id', 'config')
        .single();

      if (settingsError || !settingsData) {
        toast.error('Settings not found.');
        return;
      }

      const perShare = Number(settingsData.fee?.amountPerShare);
      if (!perShare) toast.error('Set the fee per share in Settings first.');
      setMembers((membersData as SimpleMember[]).map(m => ({ ...m, monthlyFee: (m.shareCount || 1) * (perShare || 0) })));
    } catch (error) {
      console.error('Error loading members:', error);
      toast.error('সদস্য লোড করতে ব্যর্থ');
    }
  };

  const loadMemberFeeStatus = async (member: SimpleMember) => {
    try {
      const status = await memberDueService.getMemberFeeStatus(
        member.memberId,
        somityStartMonth,
        somityStartYear
      );
      setFeeStatus({ ...status, monthlyFee: member.monthlyFee });

      setFormData(prev => ({
        ...prev,
        startMonth: status.nextDueMonth || somityStartMonth,
        startYear: status.nextDueYear || somityStartYear,
        numberOfMonths: 1,
      }));
    } catch (error) {
      console.error('Error loading fee status:', error);
      toast.error('অবদান স্ট্যাটাস লোড করতে ব্যর্থ');
    }
  };

  // সদস্যের প্রোফাইল থেকে এলে (?memberId=...) সেই সদস্য auto-select হবে
  const presetMemberId = searchParams.get('memberId');
  useEffect(() => {
    if (!presetMemberId || selectedMember || members.length === 0) return;
    const found = members.find((m) => m.id === presetMemberId || m.memberId === presetMemberId);
    if (found) void handleSelectMember(found);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetMemberId, members]);

  const handleSelectMember = async (member: MemberCardSimpleMember) => {
    const fullMember = member as SimpleMember;
    setSelectedMember(fullMember);
    setSearchTerm('');
    setShowMemberList(false);
    setSelectedCollectorId('');
    await loadMemberFeeStatus(fullMember);
  };

  const handleSelectDepositor = (member: SimpleMember) => {
    setFormData(prev => ({
      ...prev,
      depositorName: member.fullName,
      depositorId: member.memberId,
    }));
    setShowDepositorList(false);
  };

  const handleSelectBankAccount = (accountId: string) => {
    const account = bankAccountsForSelection.find(item => item.id === accountId || item.accountId === accountId);
    setFormData(prev => ({
      ...prev,
      bankAccountId: account?.accountId || account?.id || '',
      bankAccountName: account?.accountName || '',
      bankName: account ? `${account.bankName} - ${account.accountName}` : '',
    }));
  };

  const handleClearMember = () => {
    setSelectedMember(null);
    setFeeStatus(null);
    setSelectedCollectorId('');
  };

  const handleResetForm = () => {
    handleClearMember();
    setFormData(INITIAL_FORM_DATA);
    setGeneratedReceiptId('');
    setSelectedCollectorId('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedMember) return;

    const validation = validateContributionEntry({
      memberId: selectedMember.memberId,
      memberName: selectedMember.fullName,
      calculatedMonths: formData.calculatedMonths,
      totalAmount: formData.totalAmount,
      payType: formData.payType,
      collectionStatus: formData.collectionStatus,
      bankAccountId: formData.bankAccountId,
      bankName: formData.bankName,
      bankReference: formData.bankReference,
      paymentDate: formData.paymentDate,
      depositDate: shouldShowBankDepositFields ? formData.depositDate : undefined,
      depositorId: shouldShowBankDepositFields ? formData.depositorId : undefined,
      referenceNo: formData.referenceNo || (shouldShowBankDepositFields ? formData.bankReference : undefined),
      existingPaidMonths: feeStatus?.paidMonths,
      collectorEnabled: collectorRequired,
      hasCollectors: activeCollectors.length > 0,
      selectedCollectorId: selectedCollectorId,
    });

    if (!validation.isValid) {
      validation.errors.forEach((err: string) => toast.error(err));
      return;
    }

    setSubmitting(true);

    try {
      const currentUserName = currentMember?.fullName || userData?.fullName || 'System';
      const currentUserMemberId = currentMember?.memberId || 'SYS';
      const currentUserId = user?.uid || 'system';
      
      const result = await feesService.addFeePayment({
        memberId: selectedMember.memberId,
        memberName: selectedMember.fullName,
        months: formData.calculatedMonths,
        totalAmount: formData.totalAmount,
        paymentType: formData.payType,
        paymentDate: formData.paymentDate,
        referenceNo: formData.referenceNo || undefined,
        remarks: formData.remarks || undefined,
        memberShare: selectedMember.shareCount,
        enteredById: currentUserId,
        enteredByName: currentUserName,
        enteredByMemberId: currentUserMemberId,
        collectorId: selectedCollector?.id,
        collectorName: selectedCollector?.memberName,
        collectorMemberId: selectedCollector?.memberId,
        receiptId: autoGenerateReceipt ? generatedReceiptId : undefined,
        receiptFooter: receiptFooter,
        receiptPrefix: receiptPrefix,
        collectionStatus: formData.collectionStatus,
        bankAccountId: formData.bankAccountId || undefined,
        bankAccountName: formData.bankAccountName || undefined,
        bankName: formData.bankName || undefined,
        bankReference: formData.bankReference || undefined,
        depositDate: shouldShowBankDepositFields ? formData.depositDate : undefined,
        depositorName: shouldShowBankDepositFields ? formData.depositorName : undefined,
        depositorId: shouldShowBankDepositFields ? formData.depositorId : undefined,
      });

      // ✅ Reset form first
      handleResetForm();
      setSubmitting(false);

      // ✅ Simple alert that ALWAYS works
      const message = `✅ Contribution saved!\n\nMember: ${selectedMember.fullName}\nMonths: ${formData.numberOfMonths}\nAmount: ৳${formData.totalAmount.toLocaleString()}\n\nReceipt no: ${result.receiptId}\n\nClick OK to view the receipt`;
      
      const userClicked = window.confirm(message);
      
      if (userClicked) {
        // Navigate to receipt
        window.location.href = `/contributions/receipt/${result.receiptId}`;
      } else {
        // Go to history
        window.location.href = '/contributions/history';
      }
      
    } catch (error: any) {
      console.error('Error recording contribution:', error);
      alert('ত্রুটি: ' + (error.message || 'অবদান জমা করতে ব্যর্থ হয়েছে'));
      setSubmitting(false);
    }
  };

  const isFormValid = formData.calculatedMonths.length > 0 && selectedMember !== null && !!formData.paymentDate;

  if (!contributionPermissions.canAddContribution.includes(userData?.role ?? '')) {
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <h2 className="mb-2 text-xl font-bold text-gray-900">অনুমতি নেই</h2>
        <p className="mb-4 text-gray-600">ফি এন্ট্রি করার অনুমতি আপনার নেই।</p>
        <button onClick={() => navigate(-1)} className="rounded-xl bg-green-700 px-6 py-3 font-semibold text-white">পেছনে যান</button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 py-6">
      <div className="max-w-7xl mx-auto px-4">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center p-3 bg-blue-100 rounded-full mb-4">
            <FileText className="h-8 w-8 text-blue-600" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">অবদান জমা</h1>
          <p className="text-gray-600">সদস্যের মাসিক অবদান জমা দিন ও রসিদ প্রিন্ট করুন</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1 space-y-6 member-search-area">
            <MemberSearchCard
              members={members}
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              selectedMember={selectedMember}
              onSelectMember={handleSelectMember}
              onClearMember={handleClearMember}
              showMemberList={showMemberList}
              onShowMemberListChange={setShowMemberList}
            />
            <ContributionStatusCard feeStatus={feeStatus} />
          </div>

          <div className="lg:col-span-2">
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
              <div className="px-6 py-5 border-b border-gray-200 bg-gradient-to-r from-green-50 to-white">
                <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                  <FileText className="h-5 w-5 text-green-600" />
                  অবদান জমা ফরম
                </h2>
                <p className="text-sm text-gray-500 mt-1">সঠিক তথ্য প্রদান করুন</p>
              </div>

              <div className="p-6">
                {selectedMember && feeStatus ? (
                  <form onSubmit={handleSubmit} className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          <FileText className="h-4 w-4 inline mr-1" />
                          রসিদ নম্বর
                        </label>
                        {autoGenerateReceipt ? (
                          <div className="w-full px-3 py-2.5 bg-gray-100 border border-gray-200 rounded-lg text-gray-700 font-mono text-sm">
                            {generatedReceiptId || 'উৎপন্ন হচ্ছে...'}
                          </div>
                        ) : (
                          <input
                            type="text"
                            value={formData.referenceNo}
                            onChange={(e) => setFormData(prev => ({ ...prev, referenceNo: e.target.value }))}
                            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                            placeholder="রসিদ নম্বর দিন"
                            required
                          />
                        )}
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          <Calendar className="h-4 w-4 inline mr-1" />
                          জমার তারিখ
                        </label>
                        <input
                          type="date"
                          value={formData.paymentDate}
                          onChange={(e) => setFormData(prev => ({ ...prev, paymentDate: e.target.value }))}
                          className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          required
                        />
                      </div>
                      <PaymentMethodSelector
                        allowedMethods={allowedPaymentMethods}
                        selectedMethod={formData.payType}
                        onSelect={(method) => setFormData(prev => ({
                          ...prev,
                          payType: method as PayType,
                          bankAccountId: '',
                          bankAccountName: '',
                          bankName: '',
                        }))}
                      />
                    </div>

                    {['bank', 'bikash', 'nogod', 'rocket'].includes(formData.payType) && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          <Hash className="h-4 w-4 inline mr-1" />
                          ট্রানজেকশন আইডি / রেফারেন্স নম্বর
                        </label>
                        <input
                          type="text"
                          value={formData.referenceNo}
                          onChange={(e) => setFormData(prev => ({ ...prev, referenceNo: e.target.value }))}
                          className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          placeholder="যেমন: Bkash TRXID123456, Bank Chq#001"
                        />
                      </div>
                    )}

                    {collectorEnabled && (
                      <CollectorSelect
                        collectors={activeCollectors}
                        selectedCollectorId={selectedCollectorId}
                        onSelect={(collectorId) => {
                          // click the selected collector again to clear it
                          setSelectedCollectorId(collectorId === selectedCollectorId ? '' : collectorId);
                          // keep the chosen somity account when depositing directly
                          if (formData.collectionStatus !== 'deposited') setFormData(prev => ({
                            ...prev,
                            bankAccountId: '',
                            bankAccountName: '',
                            bankName: '',
                          }));
                        }}
                        isRequired={collectorRequired && activeCollectors.length > 0}
                      />
                    )}

                    <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-5">
                      <h3 className="text-sm font-semibold text-yellow-800 mb-4 flex items-center gap-2">
                        <Calendar className="h-5 w-5" />
                        টাকার অবস্থান (Collection Status)
                      </h3>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
                        {(['collected', 'deposited', 'transferred'] as const).map((status) => {
                          const isSelected = formData.collectionStatus === status;
                          let statusLabel = '';
                          let statusDesc = '';
                          let statusColor = '';
                          
                          if (status === 'collected') {
                            statusLabel = 'সংগৃহীত';
                            statusDesc = formData.payType === 'bank' ? 'ক্যাশিয়ারের ব্যক্তিগত অ্যাকাউন্টে' : 'ক্যাশিয়ারের কাছে নগদ';
                            statusColor = 'bg-blue-100 text-blue-700 border-blue-200';
                          } else if (status === 'deposited') {
                            statusLabel = 'জমা';
                            statusDesc = 'সোমিটি ব্যাংক অ্যাকাউন্টে';
                            statusColor = 'bg-green-100 text-green-700 border-green-200';
                          } else {
                            statusLabel = 'ট্রান্সফার্ড';
                            statusDesc = 'অন্য অ্যাকাউন্টে';
                            statusColor = 'bg-purple-100 text-purple-700 border-purple-200';
                          }
                          
                          return (
                            <button
                              key={status}
                              type="button"
                              onClick={() => setFormData(prev => ({
                                ...prev,
                                collectionStatus: status,
                                bankAccountId: '',
                                bankAccountName: '',
                                bankName: '',
                              }))}
                              className={`p-3 rounded-xl text-left transition-all border-2 ${
                                isSelected
                                  ? `${statusColor} border-current shadow-md`
                                  : 'bg-white border-gray-200 hover:bg-gray-50'
                              }`}
                            >
                              <div>
                                <p className="font-semibold">{statusLabel}</p>
                                <p className="text-xs">{statusDesc}</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {(formData.collectionStatus === 'deposited' || (formData.payType === 'bank' && formData.collectionStatus === 'collected')) && (
                        <div className="mt-4 pt-4 border-t border-yellow-200">
                          {formData.payType === 'bank' && formData.collectionStatus === 'collected' && (
                            <div className="bg-blue-100 p-3 rounded-lg mb-4">
                              <p className="text-sm text-blue-700">
                                সদস্য ক্যাশিয়ারের ব্যক্তিগত ব্যাংক অ্যাকাউন্টে টাকা দিয়েছেন। নিচের তথ্য পূরণ করুন।
                              </p>
                            </div>
                          )}
                          
                          <BankAccountSelector
                            accounts={bankAccountsForSelection}
                            selectedAccountId={formData.bankAccountId}
                            onSelect={handleSelectBankAccount}
                            label={bankAccountContextLabel}
                            required={true}
                            loading={isLoadingBankAccounts}
                            accountType={formData.collectionStatus === 'deposited' ? 'somity' : 'collector'}
                          />
                          
                          {bankAccountsForSelection.length > 0 && formData.bankAccountId && (
                            <div className="mt-3">
                              <label className="block text-sm font-medium text-gray-700 mb-1">
                                রেফারেন্স নম্বর (ঐচ্ছিক)
                              </label>
                              <input
                                type="text"
                                value={formData.bankReference}
                                onChange={(e) => setFormData(prev => ({ ...prev, bankReference: e.target.value }))}
                                className="w-full px-3 py-2 border rounded-lg"
                                placeholder="স্লিপ নং / চেক নং / ট্রানজেকশন আইডি"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {shouldShowBankDepositFields && (
                      <div className="bg-green-50 border border-green-200 rounded-xl p-5">
                        <h3 className="text-sm font-semibold text-green-800 mb-4 flex items-center gap-2">
                          <Calendar className="h-5 w-5" />
                          ব্যাংকে জমার তথ্য
                        </h3>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              জমার তারিখ <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="date"
                              value={formData.depositDate}
                              onChange={(e) => setFormData(prev => ({ ...prev, depositDate: e.target.value }))}
                              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                              required
                            />
                          </div>

                          <div className="relative depositor-search-area">
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              জমাদানকারী সদস্য <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={formData.depositorName}
                              onChange={(e) => {
                                setFormData(prev => ({
                                  ...prev,
                                  depositorName: e.target.value,
                                  depositorId: '',
                                }));
                                setShowDepositorList(true);
                              }}
                              onFocus={() => setShowDepositorList(true)}
                              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                              placeholder="নাম টাইপ করুন"
                              required
                            />

                            {showDepositorList && (
                              <div className="absolute z-20 mt-1 w-full max-h-64 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg">
                                {filteredDepositors.length > 0 ? (
                                  filteredDepositors.map(member => (
                                    <button
                                      key={member.memberId}
                                      type="button"
                                      onClick={() => handleSelectDepositor(member)}
                                      className="w-full px-3 py-2 text-left hover:bg-green-50 border-b border-gray-100 last:border-b-0"
                                    >
                                      <p className="text-sm font-medium text-gray-900">{member.fullName}</p>
                                      <p className="text-xs text-gray-500">ID: {member.memberId}</p>
                                    </button>
                                  ))
                                ) : (
                                  <p className="px-3 py-2 text-sm text-gray-500">কোনো সদস্য পাওয়া যায়নি</p>
                                )}
                              </div>
                            )}
                            {formData.depositorId && (
                              <p className="text-xs text-green-700 mt-1">Selected ID: {formData.depositorId}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    <MonthSelector
                      startMonth={formData.startMonth}
                      startYear={formData.startYear}
                      numberOfMonths={formData.numberOfMonths}
                      calculatedMonths={formData.calculatedMonths}
                      somityStartYear={somityStartYear}
                      currentYear={currentYear}
                      onMonthChange={(month) => setFormData(prev => ({ ...prev, startMonth: month }))}
                      onYearChange={(year) => setFormData(prev => ({ ...prev, startYear: year }))}
                      onCountChange={(count) => setFormData(prev => ({ ...prev, numberOfMonths: count }))}
                    />

                    <ContributionSummary
                      monthlyFee={selectedMember.monthlyFee}
                      numberOfMonths={formData.numberOfMonths}
                      totalAmount={formData.totalAmount}
                    />

                    {collectorEnabled && selectedCollectorId && (
                      <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                        <div className="flex items-center gap-3 text-sm text-gray-600">
                          <UserCheck className="h-5 w-5 text-blue-600" />
                          <div className="flex flex-wrap gap-x-4 gap-y-1">
                            <span>
                              <strong>নির্বাচিত কালেক্টর:</strong>{' '}
                              {activeCollectors.find(c => c.id === selectedCollectorId)?.memberName || 'N/A'}
                            </span>
                            <span className="text-gray-300">|</span>
                            <span>
                              <strong>কালেক্টর আইডি:</strong>{' '}
                              {activeCollectors.find(c => c.id === selectedCollectorId)?.memberId || 'N/A'}
                            </span>
                            <span className="text-gray-300">|</span>
                            <span>
                              <strong>তারিখ:</strong> {new Date().toLocaleDateString('bn-BD')}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="bg-gray-50 p-4 rounded-lg border border-gray-200">
                      <div className="flex items-center gap-3 text-sm text-gray-600">
                        <FileText className="h-5 w-5 text-green-500" />
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          <span><strong>প্রবেশকারী:</strong> {currentMember?.fullName || userData?.fullName || 'System'}</span>
                          <span className="text-gray-300">|</span>
                          <span><strong>আইডি:</strong> {currentMember?.memberId || 'SYS'}</span>
                          <span className="text-gray-300">|</span>
                          <span><strong>তারিখ:</strong> {new Date().toLocaleDateString('bn-BD')}</span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        মন্তব্য (ঐচ্ছিক)
                      </label>
                      <textarea
                        value={formData.remarks}
                        onChange={(e) => setFormData(prev => ({ ...prev, remarks: e.target.value }))}
                        rows={2}
                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        placeholder="যেমন: অগ্রিম জমা, ব্যাংক এর মাধ্যমে, চেক নং ইত্যাদি..."
                      />
                    </div>

                    <div className="flex justify-end gap-3 pt-4 border-t">
                      <button
                        type="button"
                        onClick={handleResetForm}
                        className="px-6 py-2.5 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-all"
                      >
                        <X className="h-4 w-4 inline mr-2" />
                        বাতিল
                      </button>
                      <button
                        type="submit"
                        disabled={submitting || !isFormValid}
                        className="px-8 py-2.5 bg-gradient-to-r from-green-600 to-green-700 text-white rounded-lg hover:from-green-700 hover:to-green-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 transition-all shadow-md"
                      >
                        {submitting ? (
                          <Loader2 className="h-5 w-5 animate-spin" />
                        ) : (
                          <Save className="h-5 w-5" />
                        )}
                        {submitting
                          ? 'প্রক্রিয়াধীন...'
                          : `৳${formData.totalAmount.toLocaleString()} জমা দিন`}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="text-center py-20 text-gray-500">
                    <div className="w-24 h-24 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                      <UserCheck className="h-12 w-12 text-gray-400" />
                    </div>
                    <p className="text-lg font-medium text-gray-600">সদস্য নির্বাচন করুন</p>
                    <p className="text-sm text-gray-400 mt-1">বাম পাশ থেকে একজন সদস্য নির্বাচন করুন</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ContributionEntry;