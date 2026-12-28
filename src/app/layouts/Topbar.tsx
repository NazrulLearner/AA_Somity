// src/app/layouts/Topbar.tsx
// অ্যাপের উপরনের বার — adaptive:
// - Desktop (>=1024px): আগের মতোই full emerald bar সব page-এ।
// - Mobile home/dashboard: full emerald bar (সমিতির নাম, role, তারিখ)।
// - Mobile inner page: slim সাদা bar (back + বাংলা শিরোনাম + bell + avatar)।
// - Mobile focus/form page: minimal bar (back + শিরোনাম শুধু)।
// Notification আসল notices table থেকে; sample লেখা নেই।
// Dark-mode toggle সরানো হয়েছে — app-এ dark: class নেই, button-টা শুধু icon বদলাত।

import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider';
import {
  ArrowLeft,
  Bell,
  User,
  LogOut,
  ChevronDown,
  Home,
  Menu,
  Settings,
  HelpCircle,
  Shield,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { classifyPage, getDashboardPath, getPageTitle } from './adaptiveNav';
import { fetchNotices, type NoticeRow } from '../../services/noticeService';

interface TopbarProps {
  toggleSidebar?: () => void;
}

const Topbar: React.FC<TopbarProps> = ({ toggleSidebar }) => {
  const { user, userData, somityInfo, logout, isSuperAdmin } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const kind = classifyPage(location.pathname);
  const pageTitle = getPageTitle(location.pathname);

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notices, setNotices] = useState<NoticeRow[]>([]);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const slimDropdownRef = useRef<HTMLDivElement>(null);
  const slimNotifRef = useRef<HTMLDivElement>(null);

  // আসল নোটিস (notices table)। Table না থাকলে খালি — ভুয়া নোটিফিকেশন নয়।
  useEffect(() => {
    let alive = true;
    fetchNotices().then((data) => {
      if (alive && !data.dataUnavailable) setNotices(data.notices.slice(0, 5));
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        dropdownRef.current && !dropdownRef.current.contains(target) &&
        slimDropdownRef.current && !slimDropdownRef.current.contains(target)
      ) {
        setIsDropdownOpen(false);
      }
      if (
        notifRef.current && !notifRef.current.contains(target) &&
        slimNotifRef.current && !slimNotifRef.current.contains(target)
      ) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Page বদলালে dropdown বন্ধ
  useEffect(() => {
    setIsDropdownOpen(false);
    setShowNotifications(false);
  }, []);

  const getUserRole = (): string => {
    try {
      if (isSuperAdmin) return 'super_admin';
      if (!userData || !somityInfo) return '';
      return userData.role || '';
    } catch {
      return '';
    }
  };

  const userRole = getUserRole();

  const getRoleBadgeStyle = (role: string) => {
    switch (role) {
      case 'super_admin': return 'bg-purple-600 text-white';
      case 'admin': return 'bg-purple-500 text-white';
      case 'cashier': return 'bg-blue-500 text-white';
      case 'manager': return 'bg-amber-500 text-white';
      case 'accountant': return 'bg-indigo-500 text-white';
      case 'collector': return 'bg-teal-500 text-white';
      case 'member': return 'bg-green-500 text-white';
      default: return 'bg-gray-500 text-white';
    }
  };

  const getRoleText = (role: string) => {
    switch (role) {
      case 'super_admin': return 'Super Admin';
      case 'admin': return 'Admin';
      case 'cashier': return 'Cashier';
      case 'manager': return 'Manager';
      case 'accountant': return 'Accountant';
      case 'collector': return 'Collector';
      default: return 'Member';
    }
  };

  // গুরুত্বপূর্ণ নোটিস থাকলেই badge — পড়া/না-পড়া অবস্থা database-এ নেই,
  // তাই মোট সংখ্যা দিয়ে ভুয়া "unread" দেখানো হয় না।
  const importantCount = notices.filter((n) => n.is_important).length;
  const canOpenNoticeBoard =
    isSuperAdmin || ['admin', 'cashier', 'member', 'collector'].includes(userRole);

  const getCurrentDate = () => {
    const now = new Date();
    const options: Intl.DateTimeFormatOptions = {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    };
    return now.toLocaleDateString('bn-BD', options);
  };

  const handleBack = () => {
    // App-এর ভেতরে আগের page থাকলে সেখানে, নাহলে role dashboard-এ
    if (location.key && location.key !== 'default') {
      navigate(-1);
    } else {
      navigate(getDashboardPath(userRole || user?.role, isSuperAdmin));
    }
  };

  const renderNotifications = (variant: 'emerald' | 'slim') => (
    <div ref={variant === 'emerald' ? notifRef : slimNotifRef} className="relative">
      <button
        type="button"
        onClick={() => setShowNotifications(!showNotifications)}
        className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
          variant === 'emerald' ? 'hover:bg-white/10' : 'text-gray-600 hover:bg-gray-100'
        }`}
        aria-label="নোটিফিকেশন"
      >
        <Bell className={`h-5 w-5 ${variant === 'emerald' ? 'text-white' : ''}`} />
        {importantCount > 0 && (
          <span
            className={`absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full border-2 bg-red-500 px-0.5 text-[10px] text-white ${
              variant === 'emerald' ? 'border-emerald-600' : 'border-white'
            }`}
          >
            {importantCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {showNotifications && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="absolute right-0 z-50 mt-2 w-[calc(100vw-2rem)] max-w-80 rounded-xl border border-gray-100 bg-white py-2 shadow-2xl"
          >
            <div className="border-b border-gray-100 px-4 py-2">
              <h3 className="text-sm font-semibold text-gray-700">নোটিস</h3>
            </div>
            {notices.length > 0 ? (
              <>
                {notices.map((notice) => (
                  <div key={notice.id} className="px-4 py-3">
                    <p className="text-sm font-medium text-gray-800">
                      {notice.is_pinned ? '📌 ' : ''}
                      {notice.title}
                    </p>
                    {notice.body && (
                      <p className="mt-0.5 line-clamp-2 text-xs text-gray-500">{notice.body}</p>
                    )}
                    <p className="mt-1 text-xs text-gray-400">{notice.notice_date}</p>
                  </div>
                ))}
                {canOpenNoticeBoard && (
                  <div className="border-t border-gray-100 px-4 py-2">
                    <Link
                      to="/communication/notices"
                      className="text-xs font-medium text-emerald-600 hover:text-emerald-700"
                    >
                      সব নোটিস দেখুন
                    </Link>
                  </div>
                )}
              </>
            ) : (
              <p className="py-4 text-center text-sm text-gray-500">কোনো নোটিফিকেশন নেই</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  const renderAvatarMenu = (variant: 'emerald' | 'slim') => (
    <div ref={variant === 'emerald' ? dropdownRef : slimDropdownRef} className="relative">
      <button
        type="button"
        onClick={() => setIsDropdownOpen(!isDropdownOpen)}
        className={`flex min-h-10 items-center gap-2 rounded-xl p-1.5 transition-colors ${
          variant === 'emerald' ? 'hover:bg-white/10' : 'hover:bg-gray-100'
        }`}
        aria-label="প্রোফাইল মেনু"
      >
        <div className="relative flex-shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 font-bold text-white shadow-lg">
            {user?.fullName?.charAt(0) || userData?.fullName?.charAt(0) || 'U'}
          </div>
          <span
            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 bg-green-400 ${
              variant === 'emerald' ? 'border-emerald-600' : 'border-white'
            }`}
          />
        </div>
        {variant === 'emerald' && (
          <div className="hidden min-w-0 text-left sm:block">
            <p className="truncate text-xs font-semibold">
              {user?.fullName || userData?.fullName || 'User'}
            </p>
            <p className="truncate text-[10px] text-emerald-100">
              {userData?.email || ''}
            </p>
          </div>
        )}
        <ChevronDown
          className={`h-3 w-3 flex-shrink-0 transition-transform ${
            variant === 'emerald' ? 'text-white/80' : 'text-gray-500'
          } ${isDropdownOpen ? 'rotate-180' : ''}`}
        />
      </button>

      <AnimatePresence>
        {isDropdownOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="absolute right-0 z-50 mt-2 w-56 rounded-xl border border-gray-100 bg-white py-2 shadow-2xl"
          >
            <div className="border-b border-gray-100 px-4 py-3">
              <p className="text-sm font-semibold text-gray-800">
                {user?.fullName || userData?.fullName}
              </p>
              <p className="mt-1 truncate text-xs text-gray-500">{userData?.email}</p>
              {isSuperAdmin && (
                <p className="mt-1 flex items-center text-xs text-purple-600">
                  <Shield className="mr-1 h-3 w-3" />
                  Super Admin
                </p>
              )}
            </div>
            {isSuperAdmin ? (
              <Link
                to="/super-admin"
                className="flex items-center px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-50"
              >
                <Home className="mr-3 h-4 w-4 text-purple-600" />
                <span>Super Admin Dashboard</span>
              </Link>
            ) : (
              <Link
                to="/my-profile"
                className="flex items-center px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-50"
              >
                <User className="mr-3 h-4 w-4 text-emerald-600" />
                <span>প্রোফাইল</span>
              </Link>
            )}
            <Link
              to="/settings/account"
              className="flex items-center px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-50"
            >
              <Settings className="mr-3 h-4 w-4 text-emerald-600" />
              <span>সেটিংস</span>
            </Link>
            <Link
              to="/support"
              className="flex items-center px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-50"
            >
              <HelpCircle className="mr-3 h-4 w-4 text-emerald-600" />
              <span>সাহায্য</span>
            </Link>
            <div className="my-2 border-t border-gray-100" />
            <button
              type="button"
              onClick={logout}
              className="flex w-full items-center px-4 py-2 text-left text-sm text-red-600 transition-colors hover:bg-red-50"
            >
              <LogOut className="mr-3 h-4 w-4" />
              <span>লগআউট</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  return (
    <>
      {/* ===== Full emerald bar: desktop সবসময়, mobile শুধু home/dashboard ===== */}
      <motion.header
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5 }}
        className={`bg-gradient-to-r from-emerald-700 via-emerald-600 to-teal-600 text-white shadow-lg ${
          kind === 'home' ? 'block' : 'hidden lg:block'
        }`}
      >
        <div className="flex items-center justify-between px-3 py-2 lg:px-5">
          <motion.div
            className="flex min-w-0 items-center gap-2"
            initial={{ x: -20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ delay: 0.2, duration: 0.5 }}
          >
            <button
              type="button"
              onClick={toggleSidebar}
              className="-ml-1 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-white/10 lg:hidden"
              aria-label="মেনু খুলুন"
            >
              <Menu className="h-5 w-5 text-white" />
            </button>

            {isSuperAdmin && !somityInfo ? (
              <div className="flex min-w-0 items-center gap-2">
                <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-white/30 bg-white/20 backdrop-blur-sm">
                  <span className="text-sm font-bold">🌍</span>
                </div>
                <div className="min-w-0">
                  <p className="truncate whitespace-nowrap text-sm font-bold">Super Admin Panel</p>
                  <span className="mt-0.5 inline-flex rounded-full bg-purple-600 px-1.5 py-0.5 text-[10px] font-medium text-white">
                    Super Admin
                  </span>
                </div>
              </div>
            ) : somityInfo ? (
              <div className="flex min-w-0 items-center gap-2">
                <div className="relative flex-shrink-0">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/30 bg-white/20 backdrop-blur-sm">
                    <span className="text-sm font-bold">
                      {somityInfo.name?.charAt(0) || 'S'}
                    </span>
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <p className="truncate text-sm font-bold">{somityInfo.name}</p>
                    <span
                      className={`flex-shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${getRoleBadgeStyle(userRole)}`}
                    >
                      {getRoleText(userRole)}
                    </span>
                  </div>
                  <p className="mt-0.5 hidden text-[10px] text-emerald-100 min-[380px]:block">
                    {getCurrentDate()}
                  </p>
                </div>
              </div>
            ) : null}
          </motion.div>

          <motion.div
            className="flex items-center gap-1"
            initial={{ x: 20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ delay: 0.3, duration: 0.5 }}
          >
            {renderNotifications('emerald')}
            {renderAvatarMenu('emerald')}
          </motion.div>
        </div>

        <div className="h-0.5 bg-gradient-to-r from-transparent via-white/30 to-transparent" />
      </motion.header>

      {/* ===== Slim/minimal bar: শুধু mobile inner + focus page ===== */}
      {kind !== 'home' && (
        <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/90 shadow-sm backdrop-blur lg:hidden">
          <div className="flex h-[52px] items-center gap-1 px-2">
            <button
              type="button"
              onClick={handleBack}
              className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-gray-700 transition-colors hover:bg-gray-100"
              aria-label="পিছনে যান"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <h1 className="min-w-0 flex-1 truncate text-[15px] font-bold text-gray-800">
              {pageTitle}
            </h1>
            {kind === 'inner' && (
              <>
                {renderNotifications('slim')}
                {renderAvatarMenu('slim')}
              </>
            )}
          </div>
        </header>
      )}
    </>
  );
};

export default Topbar;
