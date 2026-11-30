import { Plus, Search, Trash2, UserCheck, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  createUserProfileByAdmin,
  deleteUserProfileByAdmin,
  updateUserProfileByAdmin,
} from '../lib/apiService';
import { formatFirestoreDate } from '../lib/formatters';
import {
  isBootstrapAdminEmail,
  type UserProfile,
  type UserRole,
  type UserStatus,
} from '../types';

interface UserManagementTabProps {
  users: UserProfile[];
  currentUserUid: string;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  staf: 'Staf',
  pengguna: 'Pengguna',
};

export function UserManagementTab({
  users,
  currentUserUid,
  onNotify,
}: UserManagementTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'semua' | UserRole>('semua');
  const [statusFilter, setStatusFilter] = useState<'semua' | UserStatus>('semua');

  const [showAddForm, setShowAddForm] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newDepartment, setNewDepartment] = useState('Pemasaran');
  const [newRole, setNewRole] = useState<UserRole>('staf');
  const [newStatus, setNewStatus] = useState<UserStatus>('aktif');

  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editBaseline, setEditBaseline] = useState<{
    displayName: string;
    department: string;
  } | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const editingTargetUser = useMemo(
    () => (editingUid ? users.find((u) => u.uid === editingUid) ?? null : null),
    [users, editingUid],
  );

  const hasInlineConflict = useMemo(() => {
    if (!editingUid || !editBaseline || !editingTargetUser) return false;
    const remoteChanged =
      editingTargetUser.displayName !== editBaseline.displayName ||
      (editingTargetUser.department || 'Umum') !== editBaseline.department;
    const localDirty =
      editName !== editBaseline.displayName || editDepartment !== editBaseline.department;
    return remoteChanged && localDirty;
  }, [editingUid, editBaseline, editingTargetUser, editName, editDepartment]);

  const metrics = useMemo(() => {
    return {
      total: users.length,
      admins: users.filter((u) => u.role === 'admin').length,
      staf: users.filter((u) => u.role === 'staf').length,
      pendingOrInactive: users.filter(
        (u) => u.role === 'pengguna' || u.status === 'nonaktif',
      ).length,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'semua' && u.role !== roleFilter) return false;
      if (statusFilter !== 'semua' && u.status !== statusFilter) return false;
      if (q) {
        const hay = `${u.displayName} ${u.email} ${u.department || ''} ${u.uid}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, searchQuery, roleFilter, statusFilter]);

  const handleRoleChange = async (userItem: UserProfile, nextRole: UserRole) => {
    if (isBootstrapAdminEmail(userItem.email) && nextRole !== 'admin') {
      onNotify('err', 'Peran Administrator utama tidak dapat diturunkan.');
      return;
    }
    if (userItem.uid === currentUserUid && nextRole !== 'admin') {
      onNotify('err', 'Anda tidak dapat menurunkan peran akun yang sedang digunakan.');
      return;
    }
    setBusyUid(userItem.uid);
    try {
      await updateUserProfileByAdmin(userItem.uid, {
        displayName: userItem.displayName,
        role: nextRole,
        status: userItem.status,
        department: userItem.department,
      });
      onNotify('ok', `Peran ${userItem.displayName} diubah menjadi ${ROLE_LABELS[nextRole]}.`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Gagal mengubah peran pengguna.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleStatusToggle = async (userItem: UserProfile) => {
    if (isBootstrapAdminEmail(userItem.email)) {
      onNotify('err', 'Akun Administrator utama harus tetap aktif.');
      return;
    }
    if (userItem.uid === currentUserUid) {
      onNotify('err', 'Anda tidak dapat menonaktifkan akun yang sedang digunakan.');
      return;
    }
    const nextStatus: UserStatus = userItem.status === 'aktif' ? 'nonaktif' : 'aktif';
    setBusyUid(userItem.uid);
    try {
      await updateUserProfileByAdmin(userItem.uid, {
        displayName: userItem.displayName,
        role: userItem.role,
        status: nextStatus,
        department: userItem.department,
      });
      onNotify(
        'ok',
        `Status ${userItem.displayName} diperbarui menjadi ${
          nextStatus === 'aktif' ? 'Aktif' : 'Nonaktif'
        }.`,
      );
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Gagal mengubah status akun.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleSaveDetails = async (userItem: UserProfile) => {
    if (editName.trim().length < 2) {
      onNotify('err', 'Nama tampilan minimal 2 karakter.');
      return;
    }
    setBusyUid(userItem.uid);
    try {
      await updateUserProfileByAdmin(userItem.uid, {
        displayName: editName.trim(),
        role: userItem.role,
        status: userItem.status,
        department: editDepartment.trim(),
      });
      setEditingUid(null);
      setEditBaseline(null);
      onNotify('ok', `Profil ${editName.trim()} diperbarui di NeonDB.`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Gagal menyimpan detail pengguna.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newName.trim().length < 2 || !newEmail.includes('@') || newPassword.length < 6) {
      onNotify('err', 'Lengkapi nama, email valid, dan kata sandi minimal 6 karakter.');
      return;
    }
    try {
      await createUserProfileByAdmin({
        email: newEmail.trim(),
        password: newPassword,
        displayName: newName.trim(),
        role: newRole,
        status: newStatus,
        department: newDepartment.trim(),
      });
      setNewPassword('');
      setNewEmail('');
      setNewName('');
      setShowAddForm(false);
      onNotify('ok', `Akun pengguna ${newName.trim()} berhasil ditambahkan.`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Gagal menambahkan pengguna.');
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl">
          <span className="block text-xs text-[#666159]">Total Akun Terdaftar</span>
          <span className="font-mono text-2xl font-semibold text-[#1C1B18] mt-1 block">
            {metrics.total}
          </span>
        </div>
        <div className="p-4 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl">
          <span className="block text-xs text-[#666159]">Administrator</span>
          <span className="font-mono text-2xl font-semibold text-[#9A6B3F] mt-1 block">
            {metrics.admins}
          </span>
        </div>
        <div className="p-4 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl">
          <span className="block text-xs text-[#666159]">Staf Pemasaran & Konten</span>
          <span className="font-mono text-2xl font-semibold text-[#1C1B18] mt-1 block">
            {metrics.staf}
          </span>
        </div>
        <div className="p-4 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl">
          <span className="block text-xs text-[#666159]">Menunggu / Nonaktif</span>
          <span className="font-mono text-2xl font-semibold text-[#B4690E] mt-1 block">
            {metrics.pendingOrInactive}
          </span>
        </div>
      </div>

      {/* Controls Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#666159] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, email, atau divisi..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#E3DDD3] rounded-xl focus:outline-none focus:border-[#9A6B3F]"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-[#F2EFE9] border border-[#E3DDD3] rounded-xl">
            {(['semua', 'admin', 'staf', 'pengguna'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize cursor-pointer ${
                  roleFilter === r
                    ? 'bg-[#1C1B18] text-white'
                    : 'text-[#666159] hover:text-[#1C1B18]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter status akun"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'semua' | UserStatus)}
            className="px-3 py-2 text-xs bg-white border border-[#E3DDD3] rounded-xl text-[#1C1B18]"
          >
            <option value="semua">Semua Status</option>
            <option value="aktif">Aktif</option>
            <option value="nonaktif">Nonaktif</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#9A6B3F] text-white text-xs font-semibold rounded-xl hover:bg-[#7D5530] cursor-pointer self-start lg:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Akun Staf / Admin</span>
        </button>
      </div>

      {/* Add User Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateUser}
          className="bg-white border border-[#9A6B3F] rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#9A6B3F]" />
              <h2 className="text-sm font-semibold text-[#1C1B18]">
                Tambah Akun Pengguna Baru (NeonDB)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs text-[#666159] hover:text-[#1C1B18] cursor-pointer"
            >
              Tutup
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="email"
              required
              placeholder="Email Pengguna"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="px-3 py-2 text-xs border border-[#E3DDD3] rounded-lg"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Kata Sandi (min. 6 karakter)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="px-3 py-2 text-xs border border-[#E3DDD3] rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Nama Lengkap"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="px-3 py-2 text-xs border border-[#E3DDD3] rounded-lg"
            />
            <input
              type="text"
              placeholder="Divisi (cth: Pemasaran)"
              value={newDepartment}
              onChange={(e) => setNewDepartment(e.target.value)}
              className="px-3 py-2 text-xs border border-[#E3DDD3] rounded-lg"
            />
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
              className="px-3 py-2 text-xs border border-[#E3DDD3] rounded-lg"
            >
              <option value="admin">Admin</option>
              <option value="staf">Staf</option>
              <option value="pengguna">Pengguna</option>
            </select>
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as UserStatus)}
              className="px-3 py-2 text-xs border border-[#E3DDD3] rounded-lg"
            >
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </select>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 bg-[#1C1B18] text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Simpan Profil Pengguna
            </button>
          </div>
        </form>
      )}

      {/* Users High-Density Data Grid */}
      {filteredUsers.length === 0 ? (
        <div className="p-10 bg-[#F2EFE9] border border-[#E3DDD3] rounded-2xl text-center">
          <Users className="w-7 h-7 text-[#9A6B3F] mx-auto mb-2" />
          <p className="text-sm font-medium text-[#1C1B18]">
            Belum ada pengguna yang cocok dengan filter ini.
          </p>
          <p className="text-xs text-[#666159] mt-1">
            Pengguna yang mendaftar melalui halaman Login Admin akan otomatis tercatat di tabel ini.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#E3DDD3] rounded-2xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E3DDD3] bg-[#F2EFE9]/60 text-[11px] font-mono text-[#666159]">
                <th className="py-3 px-4">Pengguna</th>
                <th className="py-3 px-4">Divisi</th>
                <th className="py-3 px-4">Peran Akses</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Terdaftar</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3DDD3] text-xs">
              {filteredUsers.map((u) => {
                const isEditing = editingUid === u.uid;
                const isSelf = u.uid === currentUserUid;
                const isBootstrap = isBootstrapAdminEmail(u.email);
                const initials = u.displayName
                  .split(' ')
                  .slice(0, 2)
                  .map((s) => s[0]?.toUpperCase() || '')
                  .join('');

                return (
                  <tr key={u.uid} className="hover:bg-[#FAF8F4]">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-[#EFECE6] border border-[#E3DDD3] flex items-center justify-center font-mono text-xs font-semibold text-[#1C1B18] shrink-0">
                          {initials || 'NK'}
                        </div>
                        <div className="min-w-0">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="px-2 py-1 text-xs border border-[#9A6B3F] rounded-md w-44"
                            />
                          ) : (
                            <p className="font-semibold text-[#1C1B18] truncate">
                              {u.displayName}{' '}
                              {isSelf && (
                                <span className="font-mono text-[11px] text-[#9A6B3F]">
                                  (Anda)
                                </span>
                              )}
                            </p>
                          )}
                          <p className="text-[#666159] font-mono text-[11px] truncate">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-[#666159]">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editDepartment}
                          onChange={(e) => setEditDepartment(e.target.value)}
                          className="px-2 py-1 text-xs border border-[#9A6B3F] rounded-md w-32"
                        />
                      ) : (
                        u.department || 'Umum'
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <select
                        aria-label={`Ubah peran ${u.displayName}`}
                        disabled={isBootstrap || isSelf || busyUid === u.uid}
                        value={u.role}
                        onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                        className="px-2.5 py-1.5 bg-[#FAF8F4] border border-[#E3DDD3] rounded-lg text-xs font-medium disabled:opacity-60"
                      >
                        <option value="admin">Admin</option>
                        <option value="staf">Staf</option>
                        <option value="pengguna">Pengguna</option>
                      </select>
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        disabled={isBootstrap || isSelf || busyUid === u.uid}
                        onClick={() => handleStatusToggle(u)}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                          u.status === 'aktif'
                            ? 'bg-[#E9F3EC] border-[#B9D8C2] text-[#2E6F40]'
                            : 'bg-[#FCECEB] border-[#F2C6C2] text-[#B42318]'
                        }`}
                      >
                        {u.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[#666159] whitespace-nowrap">
                      {formatFirestoreDate(u.createdAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                      {isEditing ? (
                        <div className="inline-flex flex-col items-end gap-1.5">
                          {hasInlineConflict && (
                            <span className="text-[11px] font-medium text-[#6B4A12]">
                              Data berubah di server
                            </span>
                          )}
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyUid === u.uid}
                              onClick={() => handleSaveDetails(u)}
                              className="px-2.5 py-1 bg-[#9A6B3F] text-white rounded-md font-medium disabled:opacity-60 cursor-pointer"
                            >
                              Simpan
                            </button>
                            <button
                              type="button"
                              disabled={busyUid === u.uid}
                              onClick={() => {
                                setEditingUid(null);
                                setEditBaseline(null);
                              }}
                              className="px-2.5 py-1 bg-[#F2EFE9] rounded-md cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busyUid === u.uid}
                            onClick={() => {
                              const dept = u.department || 'Umum';
                              setEditingUid(u.uid);
                              setEditName(u.displayName);
                              setEditDepartment(dept);
                              setEditBaseline({ displayName: u.displayName, department: dept });
                            }}
                            className="px-2.5 py-1 bg-[#F2EFE9] hover:bg-[#EAE4D8] rounded-md font-medium cursor-pointer"
                          >
                            Edit
                          </button>
                          {!isSelf && !isBootstrap && (
                            <button
                              type="button"
                              disabled={busyUid === u.uid}
                              aria-label={`Hapus ${u.displayName}`}
                              onClick={async () => {
                                setBusyUid(u.uid);
                                try {
                                  await deleteUserProfileByAdmin(u.uid);
                                  onNotify('ok', `Profil ${u.displayName} dihapus.`);
                                } catch (err) {
                                  onNotify(
                                    'err',
                                    err instanceof Error
                                      ? err.message
                                      : 'Gagal menghapus pengguna.',
                                  );
                                } finally {
                                  setBusyUid(null);
                                }
                              }}
                              className="p-1.5 text-[#B42318] hover:bg-[#FCECEB] rounded-md disabled:opacity-50 cursor-pointer inline-flex align-middle"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
