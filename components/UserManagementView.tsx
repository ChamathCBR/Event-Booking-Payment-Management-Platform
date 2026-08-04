import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useStore } from '../store';
import { ArrowLeft, Users, Plus, Trash2, Mail, Lock, ShieldAlert, Loader, Edit2 } from 'lucide-react';
import { WavyBackground } from './ui/wavy-background';

interface StaffUser {
    uid: string;
    email: string;
    firstName?: string;
    lastName?: string;
    creationTime: string;
    lastSignInTime: string;
}

export const UserManagementView: React.FC = () => {
    const { setView, goBack } = useStore();
    const [users, setUsers] = useState<StaffUser[]>([]);
    const [currentUserId, setCurrentUserId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    
    // Add User Modal State
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [newEmail, setNewEmail] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [newFirstName, setNewFirstName] = useState('');
    const [newLastName, setNewLastName] = useState('');
    const [addLoading, setAddLoading] = useState(false);

    // Edit Modal State
    const [userToEdit, setUserToEdit] = useState<StaffUser | null>(null);
    const [editEmail, setEditEmail] = useState('');
    const [editPassword, setEditPassword] = useState('');
    const [editFirstName, setEditFirstName] = useState('');
    const [editLastName, setEditLastName] = useState('');
    const [editLoading, setEditLoading] = useState(false);

    // Delete Modal State
    const [userToDelete, setUserToDelete] = useState<StaffUser | null>(null);
    const [deleteLoading, setDeleteLoading] = useState(false);

    const fetchUsers = async () => {
        setLoading(true);
        setError(null);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token;
            if (!token) throw new Error("Not authenticated");
            setCurrentUserId(session?.user?.id || null);

            const response = await fetch('/api/users', {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) {
                const data = await response.json();
                throw new Error(data.error || 'Failed to fetch users');
            }

            const data = await response.json();
            setUsers(data);
        } catch (err: any) {
            console.error(err);
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchUsers();
    }, []);

    const handleAddUser = async (e: React.FormEvent) => {
        e.preventDefault();
        setAddLoading(true);
        setError(null);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token;
            const response = await fetch('/api/users', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ email: newEmail, password: newPassword, firstName: newFirstName, lastName: newLastName })
            });

            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Failed to add user');

            setIsAddModalOpen(false);
            setNewEmail('');
            setNewPassword('');
            setNewFirstName('');
            setNewLastName('');
            fetchUsers(); // Refresh list
        } catch (err: any) {
            setError(err.message);
        } finally {
            setAddLoading(false);
        }
    };

    const openEditModal = (user: StaffUser) => {
        setUserToEdit(user);
        setEditEmail(user.email);
        setEditFirstName(user.firstName || '');
        setEditLastName(user.lastName || '');
        setEditPassword('');
    };

    const handleEditUser = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!userToEdit) return;
        setEditLoading(true);
        setError(null);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token;
            const response = await fetch(`/api/users/${userToEdit.uid}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ 
                    email: editEmail, 
                    password: editPassword || undefined,
                    firstName: editFirstName,
                    lastName: editLastName
                })
            });

            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Failed to update user');

            setUserToEdit(null);
            fetchUsers(); // Refresh list
        } catch (err: any) {
            setError(err.message);
        } finally {
            setEditLoading(false);
        }
    };

    const handleDeleteUser = async () => {
        if (!userToDelete) return;
        setDeleteLoading(true);
        setError(null);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token;
            const response = await fetch(`/api/users/${userToDelete.uid}`, {
                method: 'DELETE',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Failed to delete user');

            setUserToDelete(null);
            fetchUsers(); // Refresh list
        } catch (err: any) {
            setError(err.message);
        } finally {
            setDeleteLoading(false);
            setUserToDelete(null);
        }
    };

    return (
        <div className="min-h-screen bg-neon-dark">
            <WavyBackground
                className="max-w-7xl mx-auto p-6 space-y-6 animate-in fade-in duration-300"
                containerClassName="min-h-screen pb-0 justify-start pt-20"
                backgroundFill="#0a0a12"
            >
                <div className="flex items-center justify-between mb-8 z-10 relative">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => goBack()}
                            className="p-2 hover:bg-white/10 rounded-full transition-colors text-gray-400 hover:text-white"
                        >
                            <ArrowLeft size={24} />
                        </button>
                        <div>
                            <h1 className="text-3xl font-display font-bold text-white flex items-center gap-3">
                                <Users className="text-neon-blue" />
                                Staff Management
                            </h1>
                            <p className="text-gray-400 text-sm">Manage dashboard access for your team</p>
                        </div>
                    </div>

                    <button
                        onClick={() => setIsAddModalOpen(true)}
                        className="flex items-center gap-2 bg-neon-blue hover:bg-neon-blue/80 text-black px-4 py-2 rounded-lg font-bold transition-colors shadow-[0_0_15px_rgba(0,243,255,0.4)]"
                    >
                        <Plus size={18} />
                        <span className="text-sm">Add Staff</span>
                    </button>
                </div>

                {error && (
                    <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-4 rounded-xl flex items-center gap-3 relative z-10">
                        <ShieldAlert size={20} />
                        <p className="text-sm font-medium">{error}</p>
                    </div>
                )}

                <div className="bg-neon-card border border-gray-800 rounded-xl overflow-hidden shadow-[0_8px_32px_rgba(0,0,0,0.4)] relative z-10">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-gray-900/80 border-b border-gray-800 text-xs uppercase text-gray-500 font-medium">
                                <tr>
                                    <th className="px-6 py-4">Account</th>
                                    <th className="px-6 py-4">Created On</th>
                                    <th className="px-6 py-4">Last Login</th>
                                    <th className="px-6 py-4 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-800 bg-gray-900/40">
                                {loading ? (
                                    <tr>
                                        <td colSpan={4} className="px-6 py-12 text-center text-neon-blue">
                                            <Loader className="animate-spin mx-auto mb-2" />
                                            Loading staff members...
                                        </td>
                                    </tr>
                                ) : users.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                                            No staff members found.
                                        </td>
                                    </tr>
                                ) : (
                                    users.map((user) => {
                                        const isCurrentUser = currentUserId === user.uid;
                                        return (
                                            <tr key={user.uid} className="hover:bg-white/5 transition-colors group">
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-8 h-8 rounded-full bg-neon-blue/10 flex items-center justify-center text-neon-blue font-bold text-xs border border-neon-blue/30">
                                                            {user.email.charAt(0).toUpperCase()}
                                                        </div>
                                                        <div>
                                                            <p className="text-white font-medium text-sm flex items-center gap-2">
                                                                {user.firstName || user.lastName 
                                                                    ? `${user.firstName || ''} ${user.lastName || ''}`.trim()
                                                                    : user.email}
                                                                {isCurrentUser && (
                                                                    <span className="text-[10px] bg-green-500/20 text-green-400 px-1.5 py-0.5 rounded border border-green-500/30">YOU</span>
                                                                )}
                                                            </p>
                                                            {(user.firstName || user.lastName) && (
                                                                <p className="text-gray-400 text-xs mt-0.5">{user.email}</p>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4 text-sm text-gray-400">
                                                    {new Date(user.creationTime).toLocaleDateString()}
                                                </td>
                                                <td className="px-6 py-4 text-sm text-gray-400">
                                                    {user.lastSignInTime ? new Date(user.lastSignInTime).toLocaleDateString() : 'Never'}
                                                </td>
                                                <td className="px-6 py-4 text-right">
                                                    <div className="flex justify-end gap-2">
                                                        <button
                                                            onClick={() => openEditModal(user)}
                                                            className="text-gray-500 hover:text-neon-blue p-2 rounded-lg hover:bg-neon-blue/10 transition-colors"
                                                            title="Edit User"
                                                        >
                                                            <Edit2 size={18} />
                                                        </button>
                                                        {!isCurrentUser && (
                                                            <button
                                                                onClick={() => setUserToDelete(user)}
                                                                className="text-gray-500 hover:text-neon-pink p-2 rounded-lg hover:bg-neon-pink/10 transition-colors"
                                                                title="Delete User"
                                                            >
                                                                <Trash2 size={18} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Add User Modal */}
                {isAddModalOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                        <div className="bg-neon-card border border-gray-800 rounded-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200 shadow-2xl">
                            <div className="p-6 border-b border-gray-800">
                                <h3 className="text-xl font-display font-bold text-white flex items-center gap-2">
                                    <Plus className="text-neon-blue" /> Add New Staff Member
                                </h3>
                                <p className="text-sm text-gray-400 mt-1">They will be able to log in to this dashboard.</p>
                            </div>
                            <form onSubmit={handleAddUser} className="p-6 space-y-4">
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-300 mb-1.5">First Name</label>
                                        <input
                                            type="text"
                                            value={newFirstName}
                                            onChange={e => setNewFirstName(e.target.value)}
                                            className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2 text-white placeholder-gray-500 focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all"
                                            placeholder="First Name"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-300 mb-1.5">Last Name</label>
                                        <input
                                            type="text"
                                            value={newLastName}
                                            onChange={e => setNewLastName(e.target.value)}
                                            className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2 text-white placeholder-gray-500 focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all"
                                            placeholder="Last Name"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-1.5">Email Address</label>
                                    <div className="relative">
                                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                                        <input
                                            type="email"
                                            required
                                            value={newEmail}
                                            onChange={e => setNewEmail(e.target.value)}
                                            className="w-full bg-gray-900 border border-gray-700 rounded-lg pl-10 pr-4 py-2 text-white placeholder-gray-500 focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all"
                                            placeholder="staff@example.com"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-1.5">Initial Password</label>
                                    <div className="relative">
                                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                                        <input
                                            type="password"
                                            required
                                            minLength={6}
                                            value={newPassword}
                                            onChange={e => setNewPassword(e.target.value)}
                                            className="w-full bg-gray-900 border border-gray-700 rounded-lg pl-10 pr-4 py-2 text-white placeholder-gray-500 focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all"
                                            placeholder="Min 6 characters"
                                        />
                                    </div>
                                </div>
                                <div className="flex justify-end gap-3 mt-6">
                                    <button
                                        type="button"
                                        onClick={() => setIsAddModalOpen(false)}
                                        className="px-4 py-2 text-sm font-medium text-gray-300 hover:text-white transition-colors"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={addLoading}
                                        className="bg-neon-blue hover:bg-[#00d0eb] text-black px-6 py-2 rounded-lg font-bold text-sm transition-colors flex items-center justify-center min-w-[120px]"
                                    >
                                        {addLoading ? <Loader className="animate-spin" size={18} /> : 'Create User'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* Delete Confirmation Modal */}
                {userToDelete && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                        <div className="bg-neon-card border border-red-500/30 rounded-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200 shadow-[0_0_30px_rgba(255,0,255,0.15)]">
                            <div className="p-6 text-center">
                                <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-4 border border-red-500/20">
                                    <Trash2 className="text-neon-pink" size={32} />
                                </div>
                                <h3 className="text-xl font-bold text-white mb-2">Remove Staff Member?</h3>
                                <p className="text-sm text-gray-400">
                                    Are you sure you want to delete <span className="text-white font-medium">{userToDelete.email}</span>? They will immediately lose access to the dashboard. This action cannot be undone.
                                </p>
                                <div className="flex gap-3 justify-center mt-6">
                                    <button
                                        onClick={() => setUserToDelete(null)}
                                        className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded-lg font-medium text-sm transition-colors w-full"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handleDeleteUser}
                                        disabled={deleteLoading}
                                        className="bg-neon-pink hover:bg-[#e600e6] text-white px-4 py-2 rounded-lg font-bold text-sm transition-colors w-full flex justify-center items-center"
                                    >
                                        {deleteLoading ? <Loader className="animate-spin" size={18} /> : 'Delete User'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </WavyBackground>

            {/* Edit User Modal */}
            {userToEdit && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                    <div className="bg-neon-card border border-gray-800 rounded-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200 shadow-2xl">
                        <div className="p-6 border-b border-gray-800">
                            <h3 className="text-xl font-display font-bold text-white flex items-center gap-2">
                                <Edit2 className="text-neon-blue" /> Edit Staff Member
                            </h3>
                            <p className="text-sm text-gray-400 mt-1">Update details for this staff member.</p>
                        </div>
                        <form onSubmit={handleEditUser} className="p-6 space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-1.5">First Name</label>
                                    <input
                                        type="text"
                                        value={editFirstName}
                                        onChange={e => setEditFirstName(e.target.value)}
                                        className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2 text-white placeholder-gray-500 focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all"
                                        placeholder="First Name"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-1.5">Last Name</label>
                                    <input
                                        type="text"
                                        value={editLastName}
                                        onChange={e => setEditLastName(e.target.value)}
                                        className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2 text-white placeholder-gray-500 focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all"
                                        placeholder="Last Name"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-1.5">Email Address</label>
                                <div className="relative">
                                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                                    <input
                                        type="email"
                                        required
                                        value={editEmail}
                                        onChange={e => setEditEmail(e.target.value)}
                                        className="w-full bg-gray-900 border border-gray-700 rounded-lg pl-10 pr-4 py-2 text-white placeholder-gray-500 focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all"
                                        placeholder="staff@example.com"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-1.5">New Password (Optional)</label>
                                <div className="relative">
                                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                                    <input
                                        type="password"
                                        minLength={6}
                                        value={editPassword}
                                        onChange={e => setEditPassword(e.target.value)}
                                        className="w-full bg-gray-900 border border-gray-700 rounded-lg pl-10 pr-4 py-2 text-white placeholder-gray-500 focus:border-neon-blue focus:ring-1 focus:ring-neon-blue outline-none transition-all"
                                        placeholder="Leave blank to keep current"
                                    />
                                </div>
                            </div>
                            <div className="flex justify-end gap-3 mt-6">
                                <button
                                    type="button"
                                    onClick={() => setUserToEdit(null)}
                                    className="px-4 py-2 text-sm font-medium text-gray-300 hover:text-white transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={editLoading}
                                    className="bg-neon-blue hover:bg-[#00d0eb] text-black px-6 py-2 rounded-lg font-bold text-sm transition-colors flex items-center justify-center min-w-[120px]"
                                >
                                    {editLoading ? <Loader className="animate-spin" size={18} /> : 'Save Changes'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};
