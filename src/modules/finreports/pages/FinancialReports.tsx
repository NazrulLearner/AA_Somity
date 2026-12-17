// আর্থিক রিপোর্ট হাব (এই ফাইলের আলাদা route নেই) — routed finreports পেজগুলোর লিংক।
import React from 'react';
import { PageShell, LinkCard } from '../../../components/BasicPage';

const FinancialReports: React.FC = () => (
  <PageShell title="আর্থিক রিপোর্ট" subtitle="সব আর্থিক রিপোর্টের লিংক — প্রতিটি পেজে আসল ডেটা দেখায়।">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <LinkCard to="/finance-reports" title="আর্থিক ওভারভিউ" hint="ব্যাংক, হাতে থাকা, আদায়, বকেয়া" />
      <LinkCard to="/finance-reports/ledger" title="সাধারণ লেজার" hint="সব লেনদেন একসাথে" />
      <LinkCard to="/finance-reports/reconciliation" title="হিসাব মিলানো" hint="ব্যাংক ব্যালেন্স যাচাই" />
      <LinkCard to="/finance-reports/adjustments" title="জার্নাল সমন্বয়" hint="adjustment রেকর্ড (শুধু দেখা)" />
      <LinkCard to="/finance-reports/income-expense" title="আয়–ব্যয় প্রবাহ" hint="মাস অনুযায়ী ঢোকা–বেরোনো" />
      <LinkCard to="/finance-reports/profit-loss" title="মুনাফা–ক্ষতি সারসংক্ষেপ" hint="উদ্ভূত হিসাব" />
      <LinkCard to="/finance-reports/capital-flow" title="পুঁজি প্রবাহ" hint="টাকা ঢোকা–বেরোনো" />
      <LinkCard to="/finance-reports/wealth-summary" title="সম্পদ সারসংক্ষেপ" hint="মোট সম্পদের চিত্র" />
      <LinkCard to="/finance-reports/profit-distribution" title="মুনাফা বণ্টন" hint="সদস্য অনুযায়ী ভাগের হিসাব" />
      <LinkCard to="/reports" title="রিপোর্ট কেন্দ্র" hint="মাসিক, ঋণ, সদস্য রিপোর্ট ও এক্সপোর্ট" />
    </div>
  </PageShell>
);
export default FinancialReports;
