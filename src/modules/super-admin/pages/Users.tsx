// src/pages/super-admin/Users.tsx
import React, { useEffect, useState } from 'react';
import { supabase } from '../../../services/supabase/client';
import { Search, Shield, Ban, CheckCircle, Loader2 } from 'lucide-react';
import type { UserRole } from '../../../types/common';

interface PlatformUser {
  id: string;  // UUID from Supabase auth.users
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  memberId?: string;
  status: 'active' | 'blocked';
  createdAt: string;  // ISO string
  lastLoginAt: string;  // ISO string
}

const UsersPage: React.FC = () => {
  const [users, setUsers] = useState<PlatformUser[]>([]);
  const [filteredUsers, setFilteredUsers] = useState<PlatformUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [dataUnavailable, setDataUnavailable] = useState(false);

  useEffect(() => {
    loadUsers();
  }, []);

  useEffect(() => {
    filterUsers();
  }, [users, searchTerm, roleFilter, statusFilter]);

  const loadUsers = async () => {
    setLoading(true);
    setDataUnavailable(false);
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        throw error;
      }

      if (!data || data.length === 0) {
        setDataUnavailable(true);
      }

      const usersList: PlatformUser[] = (data || []).map(u => ({
        id: u.id,
        email: u.email,
        fullName: u.email?.split('@')[0] || 'Unknown',  // Users table doesn't have fullName, derive from email
        phone: '',  // Users table doesn't have phone
        role: u.role as UserRole,
        memberId: '',  // Would need to join with members table
        status: u.is_active ? 'active' : 'blocked',
        createdAt: u.created_at,
        lastLoginAt: u.last_login_at || u.created_at,
      }));

      setUsers(usersList);
    } catch (error) {
      console.error('Error loading users:', error);
      setDataUnavailable(true);
      // Show sample data as fallback
      setUsers([
        {
          id: 'sample-1',
          email: 'admin@aa-somity.com',
          fullName: 'System Admin',
          phone: '+8801712345678',
          role: 'super_admin',
          memberId: '',
          status: 'active',
          createdAt: new Date().toISOString(),
          lastLoginAt: new Date().toISOString(),
        },
        {
          id: 'sample-2',
          email: 'cashier@aa-somity.com',
          fullName: 'Cashier User',
          phone: '+8801812345678',
          role: 'cashier',
          memberId: '',
          status: 'active',
          createdAt: new Date().toISOString(),
          lastLoginAt: new Date().toISOString(),
        },
      ]);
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
    if (window.confirm(`Are you sure you want to ${newStatus} this user?`)) {
      try {
        const { error } = await supabase
          .from('users')
          .update({ is_active: newStatus === 'active' })
          .eq('id', uid);

        if (error) throw error;
        await loadUsers();
      } catch (error) {
        console.error('Error updating user status:', error);
        alert('Failed to update user status');
      }
    }
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'super_admin':
        return <span className="px-2 py-1 text-xs rounded-full bg-purple-100 text-purple-700 flex items-center gap-1"><Shield size={12} /> Super Admin</span>;
      case 'admin':
        return <span className="px-2 py-1 text-xs rounded-full bg-blue-100 text-blue-700">Admin</span>;
      case 'cashier':
        return <span className="px-2 py-1 text-xs rounded-full bg-green-100 text-green-700">Cashier</span>;
      case 'manager':
        return <span className="px-2 py-1 text-xs rounded-full bg-amber-100 text-amber-700">Manager</span>;
      case 'accountant':
        return <span className="px-2 py-1 text-xs rounded-full bg-indigo-100 text-indigo-700">Accountant</span>;
      case 'collector':
        return <span className="px-2 py-1 text-xs rounded-full bg-teal-100 text-teal-700">Collector</span>;
      case 'member':
        return <span className="px-2 py-1 text-xs rounded-full bg-gray-100 text-gray-600">Member</span>;
      default:
        return <span className="px-2 py-1 text-xs rounded-full bg-gray-100 text-gray-600">Unknown role</span>;
    }
  };

  const stats = {
    total: users.length,
    superAdmins: users.filter(u => u.role === 'super_admin').length,
    admins: users.filter(u => u.role === 'admin').length,
    members: users.filter(u => u.role === 'member').length,
    active: users.filter(u => u.status === 'active').length,
  };

  if (loading) {
    return <div className="flex justify-center items-center h-64"><Loader2 className="animate-spin h-12 w-12 text-green-600" /></div>;
  }

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Platform Users</h1>
          <p className="text-gray-500">Manage all users across the platform</p>
        </div>
      </div>

      {dataUnavailable && (
        <div className="mb-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg flex items-center gap-3">
          <Shield className="text-yellow-600" size={20} />
          <div>
            <p className="font-medium text-yellow-800">Data Unavailable — Showing Sample Data</p>
            <p className="text-sm text-yellow-700">Unable to fetch live user data from Supabase. This may be due to RLS policies or connection issues. Sample data shown below for reference.</p>
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
        <div className="bg-white rounded-lg shadow p-4 border border-gray-100"><p className="text-sm text-gray-500">Total Users</p><p className="text-2xl font-bold">{stats.total}</p></div>
        <div className="bg-purple-50 rounded-lg shadow p-4 border border-purple-100"><p className="text-sm text-purple-600">Super Admins</p><p className="text-2xl font-bold text-purple-700">{stats.superAdmins}</p></div>
        <div className="bg-blue-50 rounded-lg shadow p-4 border border-blue-100"><p className="text-sm text-blue-600">Admins</p><p className="text-2xl font-bold text-blue-700">{stats.admins}</p></div>
        <div className="bg-gray-50 rounded-lg shadow p-4 border border-gray-100"><p className="text-sm text-gray-600">Members</p><p className="text-2xl font-bold text-gray-700">{stats.members}</p></div>
        <div className="bg-green-50 rounded-lg shadow p-4 border border-green-100"><p className="text-sm text-green-600">Active</p><p className="text-2xl font-bold text-green-700">{stats.active}</p></div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white rounded-lg shadow p-4 mb-6 border border-gray-100">
        <div className="flex flex-wrap gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input type="text" placeholder="Search by name, email, phone..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-full pl-10 pr-4 py-2 border rounded-lg" />
          </div>
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)} className="px-4 py-2 border rounded-lg">
            <option value="all">All Roles</option>
            <option value="super_admin">Super Admin</option>
            <option value="admin">Admin</option>
            <option value="cashier">Cashier</option>
            <option value="manager">Manager</option>
            <option value="accountant">Accountant</option>
            <option value="collector">Collector</option>
            <option value="member">Member</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)} className="px-4 py-2 border rounded-lg">
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="blocked">Blocked</option>
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden border border-gray-100">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500">User</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500">Role</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500">Member ID</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500">Status</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500">Joined</th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {filteredUsers.map(user => (
              <tr key={user.id} className="hover:bg-gray-50">
                <td className="px-6 py-4">
                  <div className="font-medium">{user.fullName}</div>
                  <div className="text-sm text-gray-500">{user.email}</div>
                  <div className="text-xs text-gray-400">{user.phone}</div>
                </td>
                <td className="px-6 py-4">{getRoleBadge(user.role)}</td>
                <td className="px-6 py-4 text-sm">{user.memberId || <span className="text-gray-400">—</span>}</td>
                <td className="px-6 py-4"><span className={`px-2 py-1 text-xs rounded-full ${user.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{user.status}</span></td>
                <td className="px-6 py-4 text-sm">{new Date(user.createdAt).toLocaleDateString()}</td>
                <td className="px-6 py-4 text-right">
                  <button onClick={() => handleBlockUser(user.id, user.status)} className={`p-1 rounded ${user.status === 'active' ? 'text-red-600 hover:bg-red-50' : 'text-green-600 hover:bg-green-50'}`} title={user.status === 'active' ? 'Block User' : 'Unblock User'}>
                    {user.status === 'active' ? <Ban size={18} /> : <CheckCircle size={18} />}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {filteredUsers.length === 0 && (
          <div className="text-center py-8 text-gray-500">
            No users found
          </div>
        )}
      </div>
    </div>
  );
};

export default UsersPage;