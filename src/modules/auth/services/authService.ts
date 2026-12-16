// src/modules/auth/services/authService.ts
import {
  type User as SupabaseUser
} from '@supabase/supabase-js';
import { supabase, signUpMemberAccount } from '../../../services/supabase/client';
import { isAssignableRole } from '../../../constants/roles';
import type { UserRole } from '../../../types/common';

// Local types to maintain backward compatibility with components using this service
export interface AppUser {
  uid: string;
  email: string;
  fullName: string;
  firstName: string;
  lastName: string;
  phone: string;
  photoURL: string;
  role: UserRole;
  memberId: string;
  createdAt: Date;
  lastLoginAt: Date | null;
  updatedAt: Date | null;
}

// ============================================
// CREATE NEW USER ACCOUNT
// ============================================

export interface CreateUserAccountParams {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  memberId: string;
  role: UserRole;
}

/**
 * Creates a new user in Supabase Auth and a corresponding entry in the users table.
 * Note: Supabase sign-up triggers might also handle the users table entry,
 * but we'll do it explicitly here for consistency with the legacy flow.
 */
export const createUserAccount = async (params: CreateUserAccountParams): Promise<SupabaseUser> => {
  // Admin-only: verified fresh from DB; RLS enforces it server-side too.
  // Signup itself always creates role='member' (handle_new_user trigger);
  // privileged role is promoted afterwards by the admin session only.
  const { data: me } = await supabase.auth.getUser();
  const { data: myRow } = me?.user
    ? await supabase.from('users').select('role, is_active').eq('id', me.user.id).maybeSingle()
    : { data: null };
  if (!myRow?.is_active || !['admin', 'super_admin'].includes(myRow.role)) {
    throw new Error('শুধু অ্যাডমিন/সুপার অ্যাডমিন অ্যাকাউন্ট তৈরি করতে পারবেন।');
  }
  const role = isAssignableRole(params.role) ? params.role : 'member';
  if (role === 'super_admin' && myRow.role !== 'super_admin') {
    throw new Error('সুপার অ্যাডমিন ভূমিকা শুধু সুপার অ্যাডমিনই দিতে পারবেন।');
  }
  const { user: authUser } = await signUpMemberAccount(params.email, params.password, params.fullName);
  if (!authUser || (authUser.identities && authUser.identities.length === 0)) {
    throw new Error('এই ইমেইল আগে ব্যবহার করা হয়েছে। অন্য ইমেইল দিন।');
  }
  await supabase.from('users')
    .upsert({ id: authUser.id, email: params.email, role: 'member' },
            { onConflict: 'id', ignoreDuplicates: true });
  if (role !== 'member') {
    const { error } = await supabase.from('users')
      .update({ role, updated_at: new Date().toISOString() }).eq('id', authUser.id);
    if (error) throw error;
  }
  if (params.memberId) {
    await supabase.from('members')
      .update({ user_id: authUser.id, intended_role: role })
      .eq('id', params.memberId);
  }
  return authUser as unknown as SupabaseUser;
};

// ============================================
// SIGN IN USER
// ============================================

export const signInUser = async (email: string, password: string): Promise<SupabaseUser> => {
  try {
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) throw signInError;
    if (!data.user) throw new Error('SignIn failed');

    const user = data.user;

    // Update last_login_at in users table
    await supabase
      .from('users')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', user.id);

    console.log('✅ User signed in successfully:', user.id);
    return user;
  } catch (error: any) {
    console.error('❌ Error signing in:', error);
    if (error.message?.includes('Invalid login credentials')) throw new Error('ইমেইল বা পাসওয়ার্ড ভুল হয়েছে।');
    if (error.message?.includes('Invalid email')) throw new Error('সঠিক ইমেইল ঠিকানা দিন।');
    if (error.message?.includes('Too many requests')) throw new Error('অনেকবার ভুল চেষ্টা। পরে আবার চেষ্টা করুন।');
    throw new Error(error.message || 'লগইন করতে সমস্যা হয়েছে');
  }
};

// ============================================
// RESET PASSWORD
// ============================================

export const resetUserPassword = async (email: string): Promise<void> => {
  try {
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (resetError) throw resetError;
    console.log('📧 Password reset email sent to:', email);
  } catch (error: any) {
    console.error('❌ Error resetting password:', error);
    if (error.message?.includes('User not found')) throw new Error('এই ইমেইলে কোনো অ্যাকাউন্ট নেই।');
    if (error.message?.includes('Invalid email')) throw new Error('সঠিক ইমেইল ঠিকানা দিন।');
    throw new Error(error.message || 'পাসওয়ার্ড রিসেট করতে সমস্যা হয়েছে');
  }
};

// ============================================
// SIGN OUT
// ============================================

export const signOutUser = async (): Promise<void> => {
  try {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) throw signOutError;
    console.log('👋 User signed out');
  } catch (error: any) {
    console.error('❌ Error signing out:', error);
    throw new Error('লগআউট করতে সমস্যা: ' + error.message);
  }
};

// ============================================
// GET USER DATA
// ============================================

export const getUserData = async (uid: string): Promise<AppUser | null> => {
  try {
    // 1. Get user profile from 'users' table
    const { data: profile, error: profileError } = await supabase
      .from('users')
      .select('*')
      .eq('id', uid)
      .single();

    if (profileError) {
      if (profileError.code === 'PGRST116') return null;
      throw profileError;
    }

    // 2. Get member data linked to this user
    const { data: member, error: memberError } = await supabase
      .from('members')
      .select('id, name, phone, member_number')
      .eq('user_id', uid)
      .maybeSingle();

    const appUser: AppUser = {
      uid: profile.id,
      email: profile.email || '',
      fullName: (member?.name || '') || profile.email?.split('@')[0] || 'User',
      firstName: (member?.name || '').split(' ')[0] || '',
      lastName: (member?.name || '').split(' ').slice(1).join(' '),
      phone: member?.phone || '',
      photoURL: '',
      role: profile.role || 'member',
      memberId: member?.id || '',
      createdAt: new Date(profile.created_at),
      lastLoginAt: profile.last_login_at ? new Date(profile.last_login_at) : null,
      updatedAt: profile.updated_at ? new Date(profile.updated_at) : null,
    };

    return appUser;
  } catch (error) {
    console.error('❌ Error getting user data:', error);
    return null;
  }
};

// ============================================
// CHECK MEMBER LOGIN STATUS
// ============================================

export const checkMemberLoginStatus = async (memberId: string): Promise<{
  hasAccess: boolean; email: string | null; uid: string | null;
}> => {
  try {
    const { data: member, error } = await supabase
      .from('members')
      .select('user_id, email')
      .eq('id', memberId)
      .single();

    if (error || !member || !member.user_id) {
      return { hasAccess: false, email: null, uid: null };
    }

    return {
      hasAccess: true,
      email: member.email,
      uid: member.user_id
    };
  } catch (error) {
    console.error('❌ Error checking member login status:', error);
    return { hasAccess: false, email: null, uid: null };
  }
};

// ============================================
// UPDATE USER PROFILE
// ============================================

export const updateUserProfile = async (uid: string, updates: { fullName?: string; phone?: string; photoURL?: string }): Promise<void> => {
  try {
    // If fullName or phone is updated, we update the 'members' table as well
    // since the 'users' table in our schema is lightweight.

    const { data: member } = await supabase
      .from('members')
      .select('id')
      .eq('user_id', uid)
      .maybeSingle();

    if (member && (updates.fullName || updates.phone)) {
      await supabase
        .from('members')
        .update({
          name: updates.fullName,
          phone: updates.phone,
        })
        .eq('id', member.id);
    }

    // Update users table updated_at
    await supabase
      .from('users')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', uid);

    console.log(`✅ User profile updated for ${uid}`);
  } catch (error) {
    console.error('❌ Error updating user profile:', error);
    throw error;
  }
};

// ============================================
// CHECK EMAIL EXISTS
// ============================================

export const checkEmailExists = async (email: string): Promise<boolean> => {
  try {
    // Supabase doesn't have a direct "check if email exists" for security reasons
    // but we can try to sign up with a very short password and check the error.
    // Or we can query our 'users' table if it has all users.

    const { data, error } = await supabase
      .from('users')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    return !!data;
  } catch (error: any) {
    console.error('❌ Error checking email existence:', error);
    return false;
  }
};