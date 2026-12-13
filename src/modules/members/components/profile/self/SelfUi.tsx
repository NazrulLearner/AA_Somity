// src/modules/members/components/profile/self/SelfUi.tsx
// Member self-view small shared UI components
import React from 'react';

export const SelfCard: React.FC<{
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, right, children, className = '' }) => (
  <section className={`rounded-2xl border border-gray-100 bg-white p-5 shadow-sm ${className}`}>
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <div>
        <h2 className="text-lg font-bold text-gray-900">{title}</h2>
        {subtitle && <p className="text-sm text-gray-500">{subtitle}</p>}
      </div>
      {right}
    </div>
    {children}
  </section>
);

export const Pill: React.FC<{ cls: string; children: React.ReactNode }> = ({ cls, children }) => (
  <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
    {children}
  </span>
);

export const TableWrap: React.FC<{ minWidth?: number; children: React.ReactNode }> = ({ minWidth = 600, children }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm" style={{ minWidth }}>{children}</table>
  </div>
);

export const Th: React.FC<{ children?: React.ReactNode; right?: boolean }> = ({ children, right }) => (
  <th className={`border-b border-gray-200 px-3 py-2 text-xs font-semibold text-gray-500 ${right ? 'text-right' : 'text-left'}`}>{children}</th>
);

export const Td: React.FC<{ children?: React.ReactNode; right?: boolean; mono?: boolean; bold?: boolean; muted?: boolean }> = ({
  children, right, mono, bold, muted,
}) => (
  <td className={`border-b border-gray-100 px-3 py-3 ${right ? 'text-right' : ''} ${mono ? 'font-mono text-xs' : ''} ${bold ? 'font-semibold' : ''} ${muted ? 'text-gray-500' : 'text-gray-900'}`}>
    {children}
  </td>
);

export const EmptyNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="py-6 text-center text-sm text-gray-500">{children}</p>
);
