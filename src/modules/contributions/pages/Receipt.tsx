// src/modules/contributions/pages/Receipt.tsx
// চাঁদা জমার রসিদ — Supabase contributions batch (এক entry = এক batch,
// প্রতি মাসে আলাদা row)। Entry save-এর পর সরাসরি এই page খোলে
// (Nazrul 2026-12-30); History/Claim থেকেও আবার খোলা যায়।
// Firebase-era field (paidMonthsDetails, depositStatus,
// linkedBankTransactionId…) এখানে নেই — শুধু আসল Supabase তথ্য।
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle, CheckCircle2, History, Loader2, MessageCircle,
  Plus, Printer,
} from 'lucide-react';
import { useSomitySettings } from '../../../app/context/SomitySettingsProvider';
import {
  DESTINATION_LABELS,
  PAYMENT_METHOD_LABELS,
  getReceiptBatch,
  type ContributionHistoryRow,
} from '../services/contributionEntryService';
import { convertToBengaliWords } from '../../../utils/convert/bengaliNumberToWords';

const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];
const fmtBDT = (n: number) => `৳${Math.round(n || 0).toLocaleString('en-US')}`;
const monthLabelBn = (ym: string | null): string => {
  if (!ym) return '—';
  const [y, m] = ym.split('-').map(Number);
  return m >= 1 && m <= 12 ? `${BN_MONTHS[m - 1]} ${y}` : ym;
};
const dateLabel = (iso: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('bn-BD');
};
const currentYearMonth = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

/** বাংলাদেশি নম্বর হলে wa.me-এর জন্য country code সহ digits। */
const whatsappUrl = (phone: string | null, text: string): string => {
  const encoded = encodeURIComponent(text);
  let digits = (phone ?? '').replace(/\D/g, '');
  if (digits.startsWith('01') && digits.length === 11) digits = `88${digits}`;
  return digits.length >= 10
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
};

const btnCls =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold';

const Receipt: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { settings } = useSomitySettings();
  const [rows, setRows] = useState<ContributionHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const general = settings?.general ?? {};
  const orgName: string = general.somityName || 'সমিতি';
  const orgAddress: string = general.somityAddress || '';
  const orgPhone: string = general.somityPhone || '';
  const orgEmail: string = general.somityEmail || '';
  const orgLogo: string = general.logo || '';
  const receiptFooter: string = settings?.collection?.receiptFooter || '';

  const load = React.useCallback(async () => {
    if (!id) {
      setError('রসিদ নম্বর পাওয়া যায়নি।');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const batch = await getReceiptBatch(decodeURIComponent(id));
      if (!batch.length) setError('রসিদটি পাওয়া যায়নি।');
      setRows(batch);
    } catch (err) {
      console.error('receipt load failed:', err);
      setError('রসিদ লোড করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const head = rows[0];
  const total = useMemo(() => rows.reduce((s, r) => s + r.amount, 0), [rows]);
  const thisMonth = currentYearMonth();
  const dueRows = rows.filter((r) => (r.feeMonth ?? '') <= thisMonth);
  const advanceRows = rows.filter((r) => (r.feeMonth ?? '') > thisMonth);
  const dueTotal = dueRows.reduce((s, r) => s + r.amount, 0);
  const advanceTotal = advanceRows.reduce((s, r) => s + r.amount, 0);
  const periodLabel = rows.length > 1
    ? `${monthLabelBn(rows[0].feeMonth)} – ${monthLabelBn(rows[rows.length - 1].feeMonth)} · ${rows.length} মাস`
    : monthLabelBn(rows[0]?.feeMonth ?? null);

  const shareText = head
    ? [
        `*${orgName}*`,
        'চাঁদা জমার রসিদ',
        `রসিদ নং: ${head.receiptNumber ?? id}`,
        `সদস্য: ${head.memberName}${head.memberNumber ? ` (নং ${head.memberNumber})` : ''}`,
        `মাস: ${periodLabel}`,
        advanceRows.length
          ? `বকেয়া ${dueRows.length} মাস = ${fmtBDT(dueTotal)} · অগ্রিম ${advanceRows.length} মাস = ${fmtBDT(advanceTotal)}`
          : '',
        `*মোট জমা: ${fmtBDT(total)}*`,
        `তারিখ: ${dateLabel(head.date)}`,
        head.collectorName ? `কালেক্টর: ${head.collectorName}` : '',
      ].filter(Boolean).join('\n')
    : '';

  if (loading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 bg-[#edf2ef] p-6">
        <Loader2 className="h-10 w-10 animate-spin text-emerald-800" />
        <p className="text-sm text-gray-600">রসিদ লোড হচ্ছে…</p>
      </div>
    );
  }

  if (error || !head) {
    return (
      <div className="min-h-full bg-[#edf2ef] p-4 pt-12">
        <div className="mx-auto max-w-md rounded-2xl border border-gray-200 border-t-4 border-t-red-600 bg-white p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto h-12 w-12 text-red-600" />
          <h1 className="mt-3 text-xl font-bold text-gray-900">রসিদ পাওয়া যায়নি</h1>
          <p className="mt-1 text-sm text-gray-500">
            রসিদ নং: <span className="font-mono">{id}</span>
          </p>
          <p className="mt-2 text-sm text-gray-600">{error ?? 'রসিদটি খুঁজে পাওয়া যায়নি।'}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => void load()}
              className={`${btnCls} bg-emerald-800 text-white hover:bg-emerald-900`}>
              আবার চেষ্টা করুন
            </button>
            <Link to="/contributions/history"
              className={`${btnCls} border border-gray-300 bg-white text-gray-700`}>
              <History className="h-4 w-4" /> ইতিহাস
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const hasPhone = (head.memberPhone ?? '').replace(/\D/g, '').length >= 10;

  return (
    <div className="min-h-full bg-[#edf2ef] p-4 pb-10 md:p-6">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .receipt-container, .receipt-container * { visibility: visible; }
          .receipt-container {
            position: absolute; top: 0; left: 0; right: 0;
            margin: 0; width: 100%; box-shadow: none !important;
          }
          .no-print { display: none !important; }
          .receipt-row { page-break-inside: avoid; }
          @page { size: A4; margin: 0.5cm; }
        }
      `}</style>

      <div className="mx-auto w-full max-w-2xl space-y-4">
        {/* Action buttons — print-এ যাবে না */}
        <div className="no-print flex flex-wrap gap-2">
          <button type="button" onClick={() => window.print()}
            className={`${btnCls} flex-1 bg-emerald-800 text-white hover:bg-emerald-900 sm:flex-none`}>
            <Printer className="h-4 w-4" /> Print করুন
          </button>
          <a href={whatsappUrl(head.memberPhone, shareText)} target="_blank" rel="noreferrer"
            className={`${btnCls} flex-1 bg-[#25D366] text-white hover:brightness-95 sm:flex-none`}>
            <MessageCircle className="h-4 w-4" /> WhatsApp-এ share
          </a>
          <button type="button" onClick={() => navigate('/contributions/entry')}
            className={`${btnCls} border border-emerald-800 bg-white text-emerald-800`}>
            <Plus className="h-4 w-4" /> নতুন Entry
          </button>
          <Link to="/contributions/history"
            className={`${btnCls} border border-gray-300 bg-white text-gray-700`}>
            <History className="h-4 w-4" /> History
          </Link>
        </div>
        {!hasPhone && (
          <p className="no-print text-xs text-gray-500">
            এই সদস্যের মোবাইল নম্বর সেভ নেই — WhatsApp-এ share চাপলে কাকে পাঠাবেন তা বেছে নিতে হবে।
          </p>
        )}

        {/* রসিদ */}
        <section className={`receipt-container overflow-hidden rounded-2xl border border-gray-200 border-t-4 bg-white shadow-sm ${
          advanceRows.length && !dueRows.length ? 'border-t-sky-600' : 'border-t-emerald-800'
        }`}>
          <div className="p-5 md:p-6">
            <div className="border-b-2 border-dashed border-gray-200 pb-4 text-center">
              {orgLogo && (
                <img src={orgLogo} alt="Logo" className="mx-auto mb-2 h-16 w-16 rounded-full object-contain" />
              )}
              <h1 className="text-2xl font-bold text-gray-900">{orgName}</h1>
              {orgAddress && <p className="mt-1 text-xs text-gray-500">{orgAddress}</p>}
              {(orgPhone || orgEmail) && (
                <p className="mt-1 text-xs text-gray-500">
                  {[orgPhone, orgEmail].filter(Boolean).join(' · ')}
                </p>
              )}
              <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-4 py-1.5 text-sm font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" /> চাঁদা জমার রসিদ
              </p>
            </div>

            <dl className="grid grid-cols-2 gap-3 border-b border-gray-200 py-4 text-sm">
              <div>
                <dt className="text-xs text-gray-500">রসিদ নম্বর</dt>
                <dd className="mt-0.5 break-all font-mono font-bold text-gray-900">
                  {head.receiptNumber ?? id}
                </dd>
              </div>
              <div className="text-right">
                <dt className="text-xs text-gray-500">জমার তারিখ</dt>
                <dd className="mt-0.5 font-semibold text-gray-900">{dateLabel(head.date)}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500">সদস্যের নাম</dt>
                <dd className="mt-0.5 font-semibold text-gray-900">{head.memberName}</dd>
              </div>
              <div className="text-right">
                <dt className="text-xs text-gray-500">সদস্য নম্বর</dt>
                <dd className="mt-0.5 font-mono font-semibold text-gray-900">{head.memberNumber || '—'}</dd>
              </div>
            </dl>

            {/* মাসভিত্তিক বিবরণ */}
            <div className="py-4">
              <p className="mb-2 text-sm font-semibold text-gray-900">
                পরিশোধিত মাস — {periodLabel}
              </p>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left text-xs text-gray-500">
                    <th className="py-2 pr-2 font-medium">মাস</th>
                    <th className="py-2 pr-2 font-medium">ধরন</th>
                    <th className="py-2 text-right font-medium">টাকা</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {rows.map((r) => {
                    const advance = (r.feeMonth ?? '') > thisMonth;
                    return (
                      <tr key={r.id} className="receipt-row">
                        <td className="py-2 pr-2 text-gray-800">{monthLabelBn(r.feeMonth)}</td>
                        <td className="py-2 pr-2">
                          <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            advance ? 'bg-sky-100 text-sky-800' : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {advance ? 'অগ্রিম' : 'বকেয়া/চলতি'}
                          </span>
                        </td>
                        <td className="py-2 text-right font-medium text-gray-900">{fmtBDT(r.amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {advanceRows.length > 0 && dueRows.length > 0 && (
                <p className="mt-2 text-sm text-gray-600">
                  বকেয়া {dueRows.length} মাস = <strong>{fmtBDT(dueTotal)}</strong>
                  {' · '}
                  অগ্রিম {advanceRows.length} মাস = <strong className="text-sky-700">{fmtBDT(advanceTotal)}</strong>
                </p>
              )}
            </div>

            <div className="rounded-xl bg-emerald-50 px-4 py-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">মোট জমা</p>
              <p className="mt-1 text-3xl font-bold text-emerald-800">{fmtBDT(total)}</p>
              <p className="mt-1 text-xs text-gray-600">কথায়: {convertToBengaliWords(total)}</p>
            </div>

            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 border-t border-gray-200 pt-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-gray-500">কালেক্টর</dt>
                <dd className="mt-0.5 font-medium text-gray-900">
                  {head.collectorName ?? '—'}
                  {head.collectorMemberNumber ? ` (নং ${head.collectorMemberNumber})` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500">পেমেন্ট পদ্ধতি</dt>
                <dd className="mt-0.5 font-medium text-gray-900">
                  {head.paymentMethod ? PAYMENT_METHOD_LABELS[head.paymentMethod] : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500">জমার জায়গা</dt>
                <dd className="mt-0.5 font-medium text-gray-900">
                  {head.destinationType ? DESTINATION_LABELS[head.destinationType] : '—'}
                  {head.destinationBankLabel ? ` — ${head.destinationBankLabel}` : ''}
                </dd>
              </div>
              {head.paymentReference && (
                <div>
                  <dt className="text-xs text-gray-500">ট্রানজেকশন রেফারেন্স</dt>
                  <dd className="mt-0.5 break-all font-mono text-gray-800">{head.paymentReference}</dd>
                </div>
              )}
              {head.notes && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-gray-500">নোট</dt>
                  <dd className="mt-0.5 text-gray-800">{head.notes}</dd>
                </div>
              )}
            </dl>

            <div className="mt-5 border-t-2 border-dashed border-gray-200 pt-4 text-center">
              {receiptFooter && <p className="text-xs italic text-gray-500">{receiptFooter}</p>}
              <p className="mt-1 text-xs text-gray-400">
                © {new Date().getFullYear()} {orgName} · সফটওয়্যার জেনারেটেড রসিদ
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

export default Receipt;
