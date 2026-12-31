// সদস্য লেজার — button, সদস্য search box ও export menu।
// নিয়ম: button কমপক্ষে 44px উঁচু, গাঢ় সবুজ primary, লাল শুধু বকেয়ায়।
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import type { MemberRow } from '../../../services/financeInsightsService';

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'whatsapp';

const BTN_STYLES: Record<BtnVariant, string> = {
  primary:
    'bg-somity-primary text-white hover:bg-somity-primary-dark focus-visible:ring-somity-primary-light',
  whatsapp:
    'bg-[#1da851] text-white hover:bg-[#178a43] focus-visible:ring-somity-primary-light',
  secondary:
    'border border-somity-border-strong bg-white text-somity-text-soft hover:border-somity-primary-light hover:text-somity-primary-dark focus-visible:ring-somity-primary-light',
  ghost:
    'text-somity-text-secondary hover:bg-somity-surface-muted focus-visible:ring-somity-primary-light',
};

export const LedgerButton: React.FC<{
  variant?: BtnVariant;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
  title?: string;
  'aria-expanded'?: boolean;
}> = ({ variant = 'secondary', onClick, disabled, className = '', children, title, 'aria-expanded': ariaExpanded }) => (
  <button
    type="button"
    title={title}
    aria-expanded={ariaExpanded}
    disabled={disabled}
    onClick={onClick}
    className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 ${BTN_STYLES[variant]} ${className}`}
  >
    {children}
  </button>
);

export const MemberAvatar: React.FC<{ name: string; size?: 'sm' | 'md' | 'lg' }> = ({
  name, size = 'md',
}) => {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('') || '?';
  const cls = size === 'sm'
    ? 'h-8 w-8 text-xs'
    : size === 'lg' ? 'h-12 w-12 text-base' : 'h-10 w-10 text-sm';
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full bg-somity-primary font-bold text-white ${cls}`}
    >
      {initials}
    </span>
  );
};

const STATUS_LABELS: Record<string, string> = {
  active: 'সক্রিয়',
  inactive: 'নিষ্ক্রিয়',
  pending: 'অপেক্ষমাণ',
  exited: 'বের হয়ে গেছেন',
  suspended: 'স্থগিত',
};

/**
 * সদস্য search box — ID (সদস্য নম্বর) বা নাম লিখে বাছা যায়।
 * ফলাফলে শুধু নাম, ID ও status (বকেয়ার badge নয় — হিসাব এক জায়গাতেই)।
 */
export const MemberSearchBox: React.FC<{
  members: MemberRow[];
  memberId: string;
  onChange: (id: string) => void;
}> = ({ members, memberId, onChange }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) =>
      m.name.toLowerCase().includes(q) ||
      (m.member_number ?? '').toLowerCase().includes(q),
    );
  }, [members, query]);

  return (
    <div ref={rootRef} className="relative w-full sm:w-80">
      <label htmlFor="ledger-member-search" className="mb-1 block text-xs font-semibold text-somity-text-tertiary">
        সদস্য বাছুন
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-somity-muted" />
        <input
          id="ledger-member-search"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder="সদস্য নম্বর (ID) বা নাম লিখুন…"
          autoComplete="off"
          className="min-h-[44px] w-full rounded-lg border border-somity-border-strong bg-white py-2 pl-9 pr-3 text-sm text-somity-text placeholder:text-somity-muted focus:border-somity-primary-light focus:outline-none focus:ring-2 focus:ring-somity-primary-light/30"
        />
      </div>
      {open && (
        <ul
          role="listbox"
          aria-label="সদস্য তালিকা"
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-lg border border-somity-border bg-white py-1 shadow-xl"
        >
          {filtered.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                role="option"
                aria-selected={m.id === memberId}
                onClick={() => { onChange(m.id); setQuery(''); setOpen(false); }}
                className={`flex min-h-[44px] w-full items-center gap-3 px-3 py-2 text-left transition hover:bg-somity-primary-soft focus:outline-none focus-visible:bg-somity-primary-soft ${
                  m.id === memberId ? 'bg-somity-primary-soft' : ''
                }`}
              >
                <MemberAvatar name={m.name} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-somity-text">{m.name}</span>
                  <span className="block text-xs text-somity-text-tertiary">
                    {m.member_number ?? '—'}
                    {m.status ? ` • ${STATUS_LABELS[m.status] ?? m.status}` : ''}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="px-3 py-4 text-center text-sm text-somity-text-tertiary">
              “{query}” দিয়ে কোনো সদস্য পাওয়া যায়নি।
            </li>
          )}
        </ul>
      )}
    </div>
  );
};

export interface ExportMenuItem {
  key: string;
  label: string;
  sub?: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}

export const ExportMenu: React.FC<{
  label?: string;
  items: ExportMenuItem[];
  disabled?: boolean;
}> = ({ label = 'Export', items, disabled }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-somity-border-strong bg-white px-4 py-2 text-sm font-semibold text-somity-text-soft transition hover:border-somity-primary-light hover:text-somity-primary-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-somity-primary-light disabled:cursor-not-allowed disabled:opacity-50"
      >
        {label}
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-30 mt-1 w-72 overflow-hidden rounded-lg border border-somity-border bg-white py-1 shadow-xl"
        >
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => { setOpen(false); item.onClick(); }}
              className="flex min-h-[44px] w-full items-start gap-3 px-4 py-2.5 text-left transition hover:bg-somity-primary-soft focus:outline-none focus-visible:bg-somity-primary-soft disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="mt-0.5 shrink-0 text-somity-primary">{item.icon}</span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-somity-text">{item.label}</span>
                {item.sub && <span className="block text-xs text-somity-text-tertiary">{item.sub}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
