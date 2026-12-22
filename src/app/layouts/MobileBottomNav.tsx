// src/app/layouts/MobileBottomNav.tsx
// মোবাইলের নিচের নেভিগেশন — শুধু <1024px, focus/form page-এ লুকানো থাকে
// (DashboardLayout সিদ্ধান্ত নেয়)। Desktop-এ কখনো দেখায় না।

import React from "react";
import { Link, useLocation } from "react-router-dom";
import { HandCoins, Home, Menu, User, Users } from "lucide-react";
import { useAuth } from "../providers/AuthProvider";
import { getContributionPath, getDashboardPath } from "./adaptiveNav";

interface MobileBottomNavProps {
  onMenu: () => void;
}

const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ onMenu }) => {
  const location = useLocation();
  const { user, userData, isSuperAdmin } = useAuth();
  const role = user?.role || userData?.role || null;
  const isMember = role === "member" && !isSuperAdmin;

  const homePath = getDashboardPath(role, isSuperAdmin);
  const contributionPath = getContributionPath(role, isSuperAdmin);
  const membersPath = isMember ? "/my-profile" : "/members";

  const path = location.pathname;
  const items = [
    {
      key: "home",
      label: "হোম",
      icon: Home,
      to: homePath,
      active: path === homePath,
    },
    {
      key: "contributions",
      label: "চাঁদা",
      icon: HandCoins,
      to: contributionPath,
      active: path.startsWith("/contributions"),
    },
    {
      key: "members",
      label: isMember ? "প্রোফাইল" : "সদস্য",
      icon: isMember ? User : Users,
      to: membersPath,
      active: path.startsWith("/members") || path === "/my-profile",
    },
  ];

  const itemClass = (active: boolean) =>
    `flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors ${
      active ? "text-emerald-700" : "text-gray-500"
    }`;

  return (
    <nav
      aria-label="প্রধান নেভিগেশন"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white/95 shadow-[0_-2px_12px_rgba(0,0,0,0.06)] backdrop-blur lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex max-w-lg items-stretch">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              to={item.to}
              aria-current={item.active ? "page" : undefined}
              className={itemClass(item.active)}
            >
              <span
                className={`flex h-7 w-12 items-center justify-center rounded-full ${
                  item.active ? "bg-emerald-100" : ""
                }`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <span className="leading-none">{item.label}</span>
            </Link>
          );
        })}
        <button type="button" onClick={onMenu} aria-label="মেনু খুলুন" className={itemClass(false)}>
          <span className="flex h-7 w-12 items-center justify-center rounded-full">
            <Menu className="h-5 w-5" />
          </span>
          <span className="leading-none">মেনু</span>
        </button>
      </div>
    </nav>
  );
};

export default MobileBottomNav;
