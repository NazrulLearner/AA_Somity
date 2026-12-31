// src/pages/Users/index.tsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, resetMemberPasswordViaEdgeFunction } from '../../../services/supabase/client';
import type { UserRole } from '../../../types';
import { 
  Users, 
  Search, 
  MoreVertical, 
  Trash2, 
  Shield, 
  User, 
  DollarSign,
  CheckCircle,
  XCircle,
  Loader2,
  PlusCircle
} from 'lucide-react';

interface AppUser {
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  memberId: string;
  status: 'active' | 'blocked';
  createdAt: Date;
  lastLoginAt: Date;
}

const UsersList: React.FC = () => {
  const navigate = useNavigate();
  const [users, setUsers] = useState<AppUser[]>([]);
  const [filteredUsers, setFilteredUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [actionMenu, setActionMenu] = useState<string | null>(null);
  const [blockingId, setBlockingId] = useState<string | null>(null);
  // Admin password reset (forgot-password replacement, admin-only page)
  const [resetTarget, setResetTarget] = useState<AppUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetDone, setResetDone] = useState(false);

  useEffect(() => {
    loadUsers();
  }, []);

  useEffect(() => {
    filterUsers();
  }, [users, searchTerm, roleFilter, statusFilter]);

  const loadUsers = async () => {
    setLoading(true);
    try {
      // Get all users from Supabase with embedded member details
      const { data, error } = await supabase
        .from('users')
        .select('id, email, role, created_at, last_login_at, is_active, members!members_user_id_fkey(member_number, name, phone)');

      if (error) throw error;

      const usersList: AppUser[] = (data || []).map((row: any) => {
        const m = row.members?.[0];
        const computedName = m ? (m.name || '') : '';
        return {
          uid: row.id,
          email: row.email,
          fullName: computedName || row.email?.split('@')[0] || '',
          phone: m?.phone || '',
          role: row.role || 'member',
          memberId: m?.member_number || '',
          status: row.is_active === false ? 'blocked' : 'active',
          createdAt: row.created_at ? new Date(row.created_at) : new Date(),
          lastLoginAt: row.last_login_at ? new Date(row.last_login_at) : new Date(),
        };
      });

      setUsers(usersList);
    } catch (error) {
      console.error('Error loading users:', error);
    } finally {
      setLoading(false);
    }
  };

  const filterUsers = () => {
    let filtered = [...users];
    
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(u => 
        u.fullName.toLowerCase().includes(term) ||
        u.email.toLowerCase().includes(term) ||
        u.memberId.toLowerCase().includes(term) ||
        u.phone.includes(term)
      );
    }
    
    if (roleFilter !== 'all') {
      filtered = filtered.filter(u => u.role === roleFilter);
    }
    
    if (statusFilter !== 'all') {
      filtered = filtered.filter(u => u.status === statusFilter);
    }
    
    setFilteredUsers(filtered);
  };

  const handleBlockUser = async (uid: string, currentStatus: string) => {
    const newStatus = currentStatus === 'active' ? 'blocked' : 'active';
    if (!window.confirm(`Are you sure you want to ${newStatus} this user?`)) return;
    
    setBlockingId(uid);
    try {
      const isActive = currentStatus === 'blocked'; // toggle: if blocked, make active
      await supabase.from('users').update({ is_active: isActive }).eq('id', uid);
      await loadUsers();
    } catch (error) {
      console.error('Error updating user status:', error);
      alert('Failed to update user status');
    } finally {
      setBlockingId(null);
      setActionMenu(null);
    }
  };

  const openReset = (user: AppUser) => {
    setResetTarget(user);
    setResetPassword('');
    setResetError('');
    setResetDone(false);
    setActionMenu(null);
  };

  const generateTempPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    const bytes = new Uint8Array(10);
    crypto.getRandomValues(bytes);
    setResetPassword(Array.from(bytes, (b) => chars[b % chars.length]).join(''));
  };

  const submitReset = async () => {
    if (!resetTarget || resetting) return;
    if (resetPassword.length < 8) {
      setResetError('পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।');
      return;
    }
    if (!window.confirm(`${resetTarget.fullName}-এর জন্য নতুন অস্থায়ী পাসওয়ার্ড সেট করবেন? পুরনো পাসওয়ার্ড আর চলবে না।`)) return;
    setResetting(true);
    setResetError('');
    try {
      await resetMemberPasswordViaEdgeFunction({
        targetUserId: resetTarget.uid,
        newPassword: resetPassword,
      });
      setResetDone(true);
    } catch (error: any) {
      setResetError(error?.message || 'পাসওয়ার্ড বদলাতে সমস্যা। আবার চেষ্টা করুন।');
    } finally {
      setResetting(false);
    }
  };

  const handleDeleteUser = async (uid: string, name: string) => {
    if (!window.confirm(`Are you sure you want to delete "${name}"? This action cannot be undone.`)) return;

    try {
      await supabase.from('users').delete().eq('id', uid);
      await loadUsers();
    } catch (error) {
      console.error('Error deleting user:', error);
      alert('Failed to delete user');
    } finally {
      setActionMenu(null);
    }
  };

  const getRoleBadge = (role: string) => {
    switch(role) {
      case 'admin':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800"><Shield size={12} className="mr-1" />Admin</span>;
      case 'cashier':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800"><DollarSign size={12} className="mr-1" />Cashier</span>;
      case 'super_admin':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-200 text-purple-900"><Shield size={12} className="mr-1" />Super Admin</span>;
      case 'manager':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800"><User size={12} className="mr-1" />Manager</span>;
      case 'accountant':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800"><DollarSign size={12} className="mr-1" />Accountant</span>;
      case 'collector':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-teal-100 text-teal-800"><User size={12} className="mr-1" />Collector</span>;
      case 'member':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800"><User size={12} className="mr-1" />Member</span>;
      default:
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700"><User size={12} className="mr-1" />Unknown role</span>;
    }
  };

  const stats = {
    total: users.length,
    admins: users.filter(u => u.role === 'admin').length,
    cashiers: users.filter(u => u.role === 'cashier').length,
    members: users.filter(u => u.role === 'member').length,
    active: users.filter(u => u.status === 'active').length,
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="animate-spin h-8 w-8 text-green-600" />
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Users Management</h1>
          <p className="text-sm text-gray-500 mt-1">Manage all users in this somity</p>
        </div>
        <button
          onClick={() => navigate('/users/create-member-account')}
          className="inline-flex items-center px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
        >
          <PlusCircle size={18} className="mr-2" />
          Add User
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-sm text-gray-500">Total Users</p>
          <p className="text-2xl font-bold">{stats.total}</p>
        </div>
        <div className="bg-purple-50 rounded-lg shadow p-4">
          <p className="text-sm text-purple-600">Admins</p>
          <p className="text-2xl font-bold text-purple-700">{stats.admins}</p>
        </div>
        <div className="bg-blue-50 rounded-lg shadow p-4">
          <p className="text-sm text-blue-600">Cashiers</p>
          <p className="text-2xl font-bold text-blue-700">{stats.cashiers}</p>
        </div>
        <div className="bg-green-50 rounded-lg shadow p-4">
          <p className="text-sm text-green-600">Members</p>
          <p className="text-2xl font-bold text-green-700">{stats.members}</p>
        </div>
        <div className="bg-emerald-50 rounded-lg shadow p-4">
          <p className="text-sm text-emerald-600">Active</p>
          <p className="text-2xl font-bold text-emerald-700">{stats.active}</p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white rounded-lg shadow p-4 mb-6">
        <div className="flex flex-wrap gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search by name, email, member ID or phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border rounded-lg focus:ring-2 focus:ring-green-500"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
            className="px-4 py-2 border rounded-lg focus:ring-2 focus:ring-green-500"
          >
            <option value="all">All Roles</option>
            <option value="admin">Admin</option>
            <option value="cashier">Cashier</option>
            <option value="manager">Manager</option>
            <option value="accountant">Accountant</option>
            <option value="collector">Collector</option>
            <option value="super_admin">Super Admin</option>
            <option value="member">Member</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-4 py-2 border rounded-lg focus:ring-2 focus:ring-green-500"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="blocked">Blocked</option>
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">User</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Contact</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Role</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Joined</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                    <Users className="w-12 h-12 mx-auto text-gray-300 mb-3" />
                    <p>No users found</p>
                  </td>
                </tr>
              ) : (
                filteredUsers.map(user => (
                  <tr key={user.uid} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <div className="flex items-center">
                        <div className="flex-shrink-0 h-10 w-10 bg-gradient-to-br from-green-400 to-emerald-500 rounded-lg flex items-center justify-center text-white font-bold">
                          {user.fullName.charAt(0).toUpperCase()}
                        </div>
                        <div className="ml-4">
                          <div className="text-sm font-medium text-gray-900">{user.fullName}</div>
                          <div className="text-xs text-gray-500">{user.memberId}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm text-gray-900">{user.email}</div>
                      <div className="text-xs text-gray-500">{user.phone || 'No phone'}</div>
                    </td>
                    <td className="px-6 py-4">{getRoleBadge(user.role)}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2 py-1 text-xs rounded-full ${
                        user.status === 'active' 
                          ? 'bg-green-100 text-green-700' 
                          : 'bg-red-100 text-red-700'
                      }`}>
                        {user.status === 'active' ? <CheckCircle size={12} className="mr-1" /> : <XCircle size={12} className="mr-1" />}
                        {user.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500">
                      {new Date(user.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="relative">
                        <button
                          onClick={() => setActionMenu(actionMenu === user.uid ? null : user.uid)}
                          className="p-2 hover:bg-gray-100 rounded-lg"
                        >
                          <MoreVertical size={18} className="text-gray-400" />
                        </button>
                        
                        {actionMenu === user.uid && (
                          <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg shadow-lg border z-10">
                            <button
                              onClick={() => handleBlockUser(user.uid, user.status)}
                              disabled={blockingId === user.uid}
                              className="flex items-center w-full px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                            >
                              {blockingId === user.uid ? (
                                <Loader2 className="w-4 h-4 mr-3 animate-spin" />
                              ) : user.status === 'active' ? (
                                <XCircle size={16} className="mr-3 text-red-500" />
                              ) : (
                                <CheckCircle size={16} className="mr-3 text-green-500" />
                              )}
                              {user.status === 'active' ? 'Block User' : 'Unblock User'}
                            </button>
                            <button
                              onClick={() => openReset(user)}
                              className="flex items-center w-full px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                            >
                              <Shield size={16} className="mr-3 text-emerald-700" />
                              নতুন পাসওয়ার্ড সেট করুন
                            </button>
                            <div className="border-t my-1"></div>
                            <button
                              onClick={() => handleDeleteUser(user.uid, user.fullName)}
                              className="flex items-center w-full px-4 py-2 text-sm text-red-600 hover:bg-red-50"
                            >
                              <Trash2 size={16} className="mr-3" />
                              Delete User
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border-t-4 border-emerald-800">
            <h2 className="text-lg font-bold text-gray-900">নতুন অস্থায়ী পাসওয়ার্ড</h2>
            <p className="mt-1 text-sm text-gray-500">
              {resetTarget.fullName} ({resetTarget.email}) — এই পাসওয়ার্ডটি সদস্যকে জানিয়ে দিন।
              লগইনের পর তিনি Settings → Account থেকে নিজের পাসওয়ার্ড বদলে নেবেন।
            </p>
            {resetDone ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
                  পাসওয়ার্ড সেট হয়েছে: <span className="font-mono font-bold">{resetPassword}</span>
                  <br />এটি এখনই সদস্যকে জানান — পরে আর দেখা যাবে না।
                </div>
                <button
                  onClick={() => setResetTarget(null)}
                  className="min-h-[44px] w-full rounded-lg bg-emerald-800 px-4 font-semibold text-white hover:bg-emerald-900"
                >
                  বন্ধ করুন
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    placeholder="কমপক্ষে ৮ অক্ষর"
                    className="min-h-[44px] flex-1 rounded-lg border px-3 font-mono text-sm focus:ring-2 focus:ring-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={generateTempPassword}
                    className="min-h-[44px] rounded-lg border border-emerald-800 px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
                  >
                    তৈরি করুন
                  </button>
                </div>
                {resetError && (
                  <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{resetError}</p>
                )}
                <div className="flex gap-2">
                  <button
                    onClick={() => setResetTarget(null)}
                    disabled={resetting}
                    className="min-h-[44px] flex-1 rounded-lg border px-4 font-semibold text-gray-700 disabled:opacity-50"
                  >
                    বাতিল
                  </button>
                  <button
                    onClick={submitReset}
                    disabled={resetting || resetPassword.length < 8}
                    className="min-h-[44px] flex-1 rounded-lg bg-emerald-800 px-4 font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                  >
                    {resetting ? 'সেট হচ্ছে…' : 'পাসওয়ার্ড সেট করুন'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default UsersList;
