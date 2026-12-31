// src/app/providers/AuthProvider.tsx
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  type User as SupabaseUser,
  type Session,
} from '@supabase/supabase-js';
import { supabase } from '../../services/supabase/client';
import type { UserRole } from '../../types/common';

// ============================================
// Somity Type (Single somity app)
// ============================================

interface SomityInfo {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  settings: Record<string, unknown>;
}

// ============================================
// AUTH CONTEXT TYPES
// ============================================

// Multi-role foundation: store roles array in userData even though
// the current UI renders only one role per user. Future work will
// expose multi-role selection in Admin/User management pages.
export interface AuthUser {
  id: string;
  uid: string;
  email: string;
  fullName: string;
  /** Primary display role (derived from userData.role for backward compat) */
  role: UserRole;
  /** Full roles array — foundation for multi-role support */
  roles: UserRole[];
  memberId: string;
}

export interface AppUser {
  uid: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string;
  photoURL: string;
  role: UserRole;
  memberId: string;
  createdAt: Date;
  lastLoginAt: Date | null;
  updatedAt: Date | null;
}

export interface Member {
  id: string;
  memberId: string;
  uid: string | null;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string;
  email: string;
  nidNumber: string;
  dateOfBirth: string;
  fatherName: string;
  motherName: string;
  spouseName: string;
  address: Record<string, unknown>;
  membership: Record<string, unknown>;
  financials: Record<string, unknown>;
  verification: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

export interface AuthContextType {
  user: AuthUser | null;
  userData: AppUser | null;
  somityInfo: SomityInfo | null;
  currentMember: Member | null;
  loading: boolean;
  error: string | null;

  signIn: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;

  refreshUserData: () => Promise<void>;
  hasPermission: (requiredRoles: UserRole[]) => boolean;

  isSuperAdmin: boolean;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

// ============================================
// AUTH PROVIDER
// ============================================

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [supabaseUser, setSupabaseUser] = useState<SupabaseUser | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [userData, setUserData] = useState<AppUser | null>(null);
  const [somityInfo, setSomityInfo] = useState<SomityInfo | null>(null);
  const [currentMember, setCurrentMember] = useState<Member | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Ref to prevent redundant somity_settings reads across auth-state transitions.
  // somity_settings/config is a singleton — fetch once after initial auth load.
  const somityInfoLoadedRef = useRef(false);

  // In-flight loadUserData, keyed by user id. getSession() and
  // onAuthStateChange(INITIAL_SESSION) both fire on refresh; without
  // this they would fetch the profile twice.
  const userDataLoadRef = useRef<{ userId: string; promise: Promise<void> } | null>(null);

  // ============================================
  // LOAD SOMITY INFO (from somity_settings/config)
  // Fetched once per session, not on every auth-state change.
  // ============================================

  const loadSomityInfo = async () => {
    if (somityInfoLoadedRef.current) return;
    somityInfoLoadedRef.current = true;

    try {
      const { data, error: settingsError } = await supabase
        .from('somity_settings')
        .select('*')
        .eq('id', 'config')
        .single();

      if (settingsError && settingsError.code !== 'PGRST116') {
        throw settingsError;
      }

      if (data) {
        const general = (data.general as Record<string, unknown>) || {};
        setSomityInfo({
          id: 'config',
          name: (general.somityName as string) || 'আমাদের সোমিটি',
          email: (general.somityEmail as string) || '',
          phone: (general.somityPhone as string) || '',
          address: (general.somityAddress as string) || '',
          settings: data,
        });
      } else {
        setSomityInfo({
          id: 'config',
          name: 'আমাদের সোমিটি',
          email: '',
          phone: '',
          address: '',
          settings: {},
        });
      }
    } catch (err) {
      console.error('Error loading somity info:', err);
      // Set defaults on error so the app never breaks
      setSomityInfo({
        id: 'config',
        name: 'আমাদের সোমিটি',
        email: '',
        phone: '',
        address: '',
        settings: {},
      });
    }
  };

  // ============================================
  // LOAD MEMBER DATA
  // ============================================

  const loadMemberData = async (memberId: string) => {
    try {
      const { data, error: memberError } = await supabase
        .from('members')
        .select('*')
        .eq('id', memberId)
        .single();

      if (memberError && memberError.code !== 'PGRST116') {
        throw memberError;
      }

      if (data) {
        const fullName = (data.name || '');
        setCurrentMember({
          id: data.id,
          memberId: data.member_number,
          uid: data.user_id,
          firstName: data.first_name || (data.name || '').trim().split(/\s+/)[0] || '',
          middleName: data.middle_name || '',
          lastName: data.last_name || (data.name || '').trim().split(/\s+/).slice(1).join(' '),
          fullName: fullName,
          phone: data.phone || '',
          email: data.email || '',
          nidNumber: data.nid || '',
          dateOfBirth: data.date_of_birth || '',
          fatherName: data.father_name || '',
          motherName: data.mother_name || '',
          spouseName: data.spouse_name || '',
          address: {
            current: data.address,
            permanent: data.address_bn,
          },
          membership: {
            joinDate: data.join_date,
            status: data.status,
          },
          financials: {},
          verification: {},
          metadata: {},
        } as Member);
      } else {
        setCurrentMember(null);
      }
    } catch (err) {
      console.error('Error loading member data:', err);
    }
  };

  // ============================================
  // LOAD USER DATA
  // ============================================

  const loadUserDataOnce = async (user: SupabaseUser) => {
    try {
      // Get user profile from users table
      const { data: userProfile, error: userError } = await supabase
        .from('users')
        .select('*')
        .eq('id', user.id)
        .single();

      if (userError && userError.code !== 'PGRST116') {
        throw userError;
      }

      if (userProfile) {
        const appUser: AppUser = {
          uid: userProfile.id,
          email: userProfile.email,
          firstName: userProfile.email?.split('@')[0] || '',
          lastName: '',
          fullName: userProfile.email?.split('@')[0] || '',
          phone: '',
          photoURL: '',
          role: userProfile.role,
          memberId: '',
          createdAt: new Date(userProfile.created_at),
          lastLoginAt: userProfile.last_login_at ? new Date(userProfile.last_login_at) : null,
          updatedAt: userProfile.updated_at ? new Date(userProfile.updated_at) : null,
        };

        // Try to get member info linked to this user
        const { data: memberData } = await supabase
          .from('members')
          .select('id, member_number, name')
          .eq('user_id', user.id)
          .maybeSingle();

        if (memberData) {
          appUser.memberId = memberData.id;
          appUser.fullName = (memberData.name || '') || appUser.fullName;
        }

        setUserData(appUser);

        if (appUser.memberId) {
          await loadMemberData(appUser.memberId);
        }
      } else {
        console.warn('User document not found for:', user.id);
        setUserData(null);
      }
    } catch (err) {
      console.error('Error loading user data:', err);
    }
  };

  const loadUserData = (user: SupabaseUser): Promise<void> => {
    const inFlight = userDataLoadRef.current;
    if (inFlight && inFlight.userId === user.id) return inFlight.promise;
    const promise = loadUserDataOnce(user).finally(() => {
      if (userDataLoadRef.current?.promise === promise) {
        userDataLoadRef.current = null;
      }
    });
    userDataLoadRef.current = { userId: user.id, promise };
    return promise;
  };

  // ============================================
  // LISTEN TO AUTH STATE
  // ============================================

  useEffect(() => {
    // Load somity settings once (lazy — won't block auth state listener)
    void loadSomityInfo();

    let cancelled = false;

    // Safety net: never spin forever. If the session check has not
    // resolved in 10s (network/Supabase trouble), stop loading and
    // let routes treat the visitor as logged out (-> /login).
    const initTimeout = setTimeout(() => {
      if (!cancelled) setLoading(false);
    }, 10000);

    const finishInit = () => {
      clearTimeout(initTimeout);
      if (!cancelled) setLoading(false);
    };

    // Initial session check. `loading` stays true until BOTH the
    // session AND the user profile are known: `user` is derived from
    // supabaseUser + userData, so clearing loading early made
    // ProtectedRoute see "no user" on refresh and bounce a logged-in
    // member through /login before the profile arrived.
    supabase.auth
      .getSession()
      .then(async ({ data: { session } }) => {
        if (cancelled) return;
        setSession(session);
        setSupabaseUser(session?.user ?? null);
        if (session?.user) {
          await loadUserData(session.user);
        }
      })
      .catch((err) => {
        console.error('Session check failed:', err);
      })
      .finally(finishInit);

    // Listen for auth changes. Do NOT await Supabase calls inside
    // this callback (auth lock can deadlock) — defer profile loads.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      setSupabaseUser(session?.user ?? null);

      if (event === 'TOKEN_REFRESHED') return;

      if (session?.user) {
        const authUser = session.user;
        setTimeout(() => {
          void loadUserData(authUser).finally(finishInit);
        }, 0);
      } else {
        setUserData(null);
        setCurrentMember(null);
        finishInit();
      }
    });

    return () => {
      cancelled = true;
      clearTimeout(initTimeout);
      subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ============================================
  // SIGN IN
  // ============================================

  const signIn = async (email: string, password: string) => {
    try {
      setError(null);
      setLoading(true);

      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError) {
        throw signInError;
      }

      if (data.user) {
        await loadUserData(data.user);

        // Update last_login_at in users table
        try {
          await supabase
            .from('users')
            .update({ last_login_at: new Date().toISOString() })
            .eq('id', data.user.id);
        } catch (err) {
          console.warn('Could not update last login time:', err);
        }
      }

    } catch (err: any) {
      console.error('SignIn error:', err);

      if (err.message?.includes('Invalid login credentials') || err.code === 'auth/invalid_credentials') {
        setError('ইমেইল বা পাসওয়ার্ড ভুল হয়েছে।');
      } else if (err.message?.includes('Email not confirmed')) {
        setError('ইমেইল ভেরিফাই করা হয়নি। আপনার ইমেইল চেক করুন।');
      } else if (err.message?.includes('Too many requests')) {
        setError('অনেকবার ভুল চেষ্টা। পরে আবার চেষ্টা করুন।');
      } else if (err.message?.includes('Invalid email')) {
        setError('সঠিক ইমেইল ঠিকানা দিন।');
      } else {
        setError('লগইন করতে সমস্যা হয়েছে: ' + err.message);
      }
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // ============================================
  // LOGOUT
  // ============================================

  const logout = async () => {
    try {
      setError(null);
      setLoading(true);
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) throw signOutError;
    } catch (err: any) {
      console.error('Logout error:', err);
      setError('লগআউট করতে সমস্যা: ' + err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // No forgot/reset-password flow by design (2026-12-30): a member who
  // forgets contacts admin, who sets a new temporary password via the
  // create-member-account Edge Function (action: reset_password).

  // ============================================
  // REFRESH USER DATA
  // ============================================

  const refreshUserData = async () => {
    if (supabaseUser) {
      await loadUserData(supabaseUser);
    }
  };

  // ============================================
  // CHECK PERMISSION
  // Supports both legacy single-role (`role`) and future multi-role (`roles[]`) models.
  // ============================================

  const hasPermission = (requiredRoles: UserRole[]): boolean => {
    if (!userData) return false;
    // Super-admin bypass (legacy single-role check)
    if (userData.role === 'super_admin') return true;
    // Multi-role check: any of the user's roles satisfies the requirement
    const userRoles: UserRole[] = (userData as AppUser & { roles?: UserRole[] }).roles ?? [userData.role];
    return userRoles.some(r => requiredRoles.includes(r));
  };

  // ============================================
  // DERIVED VALUES
  // ============================================

  const isSuperAdmin = userData?.role === 'super_admin';

  // Build AuthUser with explicit roles array for multi-role readiness
  const authUser: AuthUser | null = supabaseUser && userData
    ? {
        id: supabaseUser.id,
        uid: supabaseUser.id,
        email: userData.email,
        fullName: userData.fullName,
        role: userData.role || 'member',
        // Spread roles if present; otherwise derive from single role field
        roles: (userData as AppUser & { roles?: UserRole[] }).roles
          ?? [(userData.role as UserRole) || 'member'],
        memberId: userData.memberId || '',
      }
    : null;

  const value: AuthContextType = {
    user: authUser,
    userData,
    somityInfo,
    currentMember,
    loading,
    error,
    signIn,
    logout,
    refreshUserData,
    hasPermission,
    isSuperAdmin,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};