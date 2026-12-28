// সদস্য লেজার — বকেয়া নোটিশ/সারাংশ export ও share-এর helper।
// Text WhatsApp-ready Bangla; ছবি (PNG) WhatsApp/Messenger-এ পাঠানোর
// প্রধান format; PDF ছবি থেকেই বানানো হয় যাতে বাংলা ঠিকমতো থাকে
// (jspdf-এর নিজস্ব font-এ বাংলা নেই)।
import { BN_MONTHS, fmtBDT } from '../../../services/financeInsightsService';
import type { CycleWealth } from '../../contributions/services/feeCycleService';

/** 'YYYY-MM' বা 'YYYY-MM-DD' → 'জুলাই 2026' */
export function bnMonthYear(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return m >= 1 && m <= 12 ? `${BN_MONTHS[m - 1]} ${y}` : key;
}

export function bnToday(): string {
  return new Date().toLocaleDateString('bn-BD', {
    day: 'numeric', month: 'long', year: 'numeric',
  });
}

/** Cycle শুরুর মাস → চলতি মাস (সহ) — যেমন 'জুলাই 2026 – ডিসেম্বর 2026' */
export function periodLabel(wealth: CycleWealth, elapsedMonths: string[]): string {
  const start = bnMonthYear(wealth.cycle.startDate.slice(0, 7));
  const end = elapsedMonths.length
    ? bnMonthYear(elapsedMonths[elapsedMonths.length - 1])
    : start;
  return start === end ? start : `${start} – ${end}`;
}

export interface NoticeInfo {
  somityName: string;
  memberName: string;
  memberNumber: string | null;
  wealth: CycleWealth;
  elapsedMonths: string[];
}

/** এক সদস্যের বকেয়া নোটিশ — WhatsApp/Messenger-এ পাঠানোর মতো text। */
export function buildNoticeText(info: NoticeInfo): string {
  const { wealth } = info;
  const paidCount = info.elapsedMonths.filter((m) => wealth.paidMonths.includes(m)).length;
  const lines: string[] = [
    `আসসালামু আলাইকুম, ${info.memberName}।`,
    '',
    `*${info.somityName}*`,
    `*বকেয়া চাঁদার নোটিশ*`,
    `সদস্য নম্বর: ${info.memberNumber ?? '—'}`,
    `Cycle ${wealth.cycle.cycleNumber} • ${periodLabel(wealth, info.elapsedMonths)} (চলতি মাসসহ)`,
    '',
    `পরিশোধিত: ${paidCount} মাস`,
  ];
  if (wealth.dueMonths.length > 0) {
    lines.push(
      `বকেয়া: ${wealth.dueMonths.length} মাস — ${wealth.dueMonths.map(bnMonthYear).join(', ')}`,
      `*মোট বকেয়া: ${fmtBDT(wealth.dueAmount)}* (মাসে ${fmtBDT(wealth.monthlyFee)})`,
      '',
      'অনুগ্রহ করে সুবিধামতো সময়ে বকেয়া চাঁদা জমা দিন। কোনো মাসের হিসাব নিয়ে প্রশ্ন থাকলে জানাবেন, আমরা মিলিয়ে দেখব।',
    );
  } else {
    lines.push('', '*আপনার কোনো বকেয়া নেই।* নিয়মিত চাঁদা জমা দেওয়ার জন্য ধন্যবাদ।');
  }
  lines.push(
    '',
    `পূর্বের জমা (opening): ${fmtBDT(wealth.openingBalance)} • মোট সম্পদ: ${fmtBDT(wealth.totalWealth)}`,
    `তারিখ: ${bnToday()}`,
    'ধন্যবাদ।',
  );
  return lines.join('\n');
}

/** সবার বকেয়া সারাংশ — গ্রুপে/সবার সামনে share করার মতো text। ফোন নম্বর নেই। */
export function buildAllDueText(
  somityName: string,
  rows: CycleWealth[],
  elapsedMonths: string[],
): string {
  const first = rows[0];
  const totalDue = rows.reduce((a, r) => a + r.dueAmount, 0);
  const totalCollected = rows.reduce((a, r) => a + r.cycleSavings, 0);
  const withDue = rows.filter((r) => r.dueMonths.length > 0).length;
  const lines: string[] = [
    `*${somityName}*`,
    `*সবার বকেয়া রিপোর্ট*`,
    `মোট সদস্য: ${rows.length} জন • আদায়: ${fmtBDT(totalCollected)} • বকেয়া: ${fmtBDT(totalDue)}`,
    first
      ? `Cycle ${first.cycle.cycleNumber} • ${periodLabel(first, elapsedMonths)} (চলতি মাসসহ, মোট ${elapsedMonths.length} মাস)`
      : '',
    '',
  ];
  rows.forEach((r, i) => {
    const paidCount = elapsedMonths.filter((m) => r.paidMonths.includes(m)).length;
    lines.push(
      r.dueMonths.length > 0
        ? `${i + 1}. ${r.memberName ?? '—'} (${r.memberNumber ?? '—'}) — পরিশোধিত ${paidCount} মাস, বকেয়া ${r.dueMonths.length} মাস, *${fmtBDT(r.dueAmount)}*`
        : `${i + 1}. ${r.memberName ?? '—'} (${r.memberNumber ?? '—'}) — পরিশোধিত ${paidCount} মাস, বকেয়া নেই ✓`,
    );
  });
  lines.push(
    '',
    `*সর্বমোট বকেয়া: ${fmtBDT(totalDue)}* (${withDue} জনের বকেয়া আছে)`,
    first ? `মাসিক চাঁদা (প্রতি সদস্য): ${fmtBDT(first.monthlyFee)}` : '',
    `তারিখ: ${bnToday()}`,
  );
  return lines.filter((l, i, arr) => l !== '' || arr[i - 1] !== '').join('\n');
}

/** বাংলাদেশি নম্বর হলে wa.me-এর জন্য country code সহ digits। */
export function whatsappUrl(phone: string | null | undefined, text: string): string {
  const encoded = encodeURIComponent(text);
  let digits = (phone ?? '').replace(/\D/g, '');
  if (digits.startsWith('01') && digits.length === 11) digits = `88${digits}`;
  return digits.length >= 10
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** DOM node → PNG blob (html2canvas lazy-load)। */
export async function nodeToPngBlob(node: HTMLElement): Promise<Blob> {
  const { default: html2canvas } = await import('html2canvas');
  const canvas = await html2canvas(node, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
  });
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('ছবি বানানো যায়নি'))),
      'image/png',
    );
  });
}

export async function downloadNodePng(node: HTMLElement, filename: string): Promise<void> {
  downloadBlob(await nodeToPngBlob(node), filename);
}

/**
 * DOM node-এর ছবি A4 PDF-এ বসিয়ে download (বাংলা ছবি হিসেবে থাকে)।
 * সদস্য বেশি হলে পৃষ্ঠা ভাগ হয়, কিন্তু কোনো table সারি মাঝখানে কাটে না:
 * [data-pdf-row] / [data-pdf-block] উপাদানগুলোর নিচের কিনারা ধরে
 * পৃষ্ঠার সীমানা বাছা হয়, তারপর canvas ওই জায়গায় কেটে প্রতি পৃষ্ঠায় বসে।
 */
export async function downloadNodePdf(node: HTMLElement, filename: string): Promise<void> {
  const { default: html2canvas } = await import('html2canvas');
  const { jsPDF } = await import('jspdf');
  const scale = 2;
  const canvas = await html2canvas(node, {
    scale,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
  });
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const imgW = pageW - margin * 2;
  const pageContentH = pageH - margin * 2;
  // এক পৃষ্ঠায় কত canvas-pixel উচ্চতা ধরে
  const pagePx = Math.floor((pageContentH / imgW) * canvas.width);

  // সারি/block-এর নিচের কিনারা (canvas pixel-এ) — এখানেই পৃষ্ঠা ভাঙা যাবে
  const nodeRect = node.getBoundingClientRect();
  const breaks = Array.from(
    node.querySelectorAll<HTMLElement>('[data-pdf-row], [data-pdf-block]'),
  )
    .map((el) => Math.round((el.getBoundingClientRect().bottom - nodeRect.top) * scale))
    .filter((y) => y > 0 && y < canvas.height)
    .sort((a, b) => a - b);

  // পৃষ্ঠার টুকরোগুলো বাছা: সীমার ভেতরে সবচেয়ে নিচের break পর্যন্ত
  const slices: Array<{ start: number; end: number }> = [];
  let start = 0;
  while (canvas.height - start > pagePx) {
    const limit = start + pagePx;
    const candidates = breaks.filter((y) => y > start && y <= limit);
    const end = candidates.length ? candidates[candidates.length - 1] : limit;
    slices.push({ start, end });
    start = end;
  }
  slices.push({ start, end: canvas.height });

  slices.forEach((slice, i) => {
    if (i > 0) pdf.addPage();
    const h = slice.end - slice.start;
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = canvas.width;
    pageCanvas.height = h;
    const ctx = pageCanvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageCanvas.width, h);
    ctx.drawImage(canvas, 0, slice.start, canvas.width, h, 0, 0, canvas.width, h);
    pdf.addImage(
      pageCanvas.toDataURL('image/png'), 'PNG',
      margin, margin, imgW, (h / canvas.width) * imgW,
    );
  });
  pdf.save(filename);
}

export type ShareResult = 'shared' | 'cancelled' | 'unsupported';

/**
 * navigator.share — মোবাইলে WhatsApp/Messengerসহ সব app-এর share sheet খোলে।
 * ছবি file সহ share করা গেলে ছবি+text, না হলে শুধু text।
 * (Messenger-এ text আগে থেকে বসানোর নির্ভরযোগ্য URL নেই, তাই share sheet-ই রাস্তা।)
 */
export async function shareNotice(opts: {
  title: string;
  text: string;
  node?: HTMLElement | null;
  filename?: string;
}): Promise<ShareResult> {
  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };
  if (typeof nav.share !== 'function') return 'unsupported';
  try {
    if (opts.node && opts.filename && typeof nav.canShare === 'function') {
      const blob = await nodeToPngBlob(opts.node);
      const file = new File([blob], opts.filename, { type: 'image/png' });
      if (nav.canShare({ files: [file] })) {
        await nav.share({ title: opts.title, text: opts.text, files: [file] });
        return 'shared';
      }
    }
    await nav.share({ title: opts.title, text: opts.text });
    return 'shared';
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    return 'unsupported';
  }
}

export const safeFilePart = (s: string) =>
  s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'member';
