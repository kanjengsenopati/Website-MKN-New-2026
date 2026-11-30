import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  UserCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { IMG_HERO } from '../data/seedData';
import {
  getAuthStatus,
  loginUser,
  setupInitialAdmin,
  type SyncStatus,
} from '../lib/apiService';
import {
  PRIMARY_ADMIN_EMAIL,
  type SiteSettings,
  type UserProfile,
} from '../types';
import { ResilientImage } from './ResilientImage';

interface AdminAuthViewProps {
  settings: SiteSettings;
  user: UserProfile | null;
  userProfile: UserProfile | null;
  isAuthorizedStaffOrAdmin: boolean;
  syncStatus?: SyncStatus;
  sessionExpiredNotice?: string | null;
  onRetrySync?: () => void;
  onExitAdmin: () => void;
  onProfileSynced: (profile: UserProfile) => void;
  onLogout?: () => void;
}

type AuthMode = 'login' | 'setup' | 'reset';

export function AdminAuthView({
  settings,
  user,
  userProfile,
  syncStatus,
  sessionExpiredNotice,
  onRetrySync,
  onExitAdmin,
  onProfileSynced,
  onLogout,
}: AdminAuthViewProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);
  const [displayName, setDisplayName] = useState('Admin Utama Kemala Nawasena');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorBanner, setErrorBanner] = useState<{ message: string } | null>(null);
  const [infoMessage, setInfoMessage] = useState('');

  useEffect(() => {
    let active = true;
    getAuthStatus()
      .then((status) => {
        if (!active) return;
        setNeedsInitialSetup(status.needsInitialSetup);
        if (status.needsInitialSetup) {
          setMode('setup');
          setEmail(PRIMARY_ADMIN_EMAIL);
        }
      })
      .catch(() => {
        // Keep login mode as default if auth status check fails transiently
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    setInfoMessage('');

    if (!email.trim() || !password) {
      setErrorBanner({ message: 'Masukkan email dan kata sandi resmi Anda.' });
      return;
    }

    setSubmitting(true);
    try {
      const { user: profile } = await loginUser(email.trim(), password);
      onProfileSynced(profile);
    } catch (err) {
      setErrorBanner({
        message: err instanceof Error ? err.message : 'Email atau kata sandi tidak valid.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    setInfoMessage('');

    if (!email.trim() || displayName.trim().length < 2 || password.length < 8) {
      setErrorBanner({
        message: 'Lengkapi nama, email valid, dan kata sandi minimal 8 karakter.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const { user: profile } = await setupInitialAdmin({
        email: email.trim(),
        password,
        displayName: displayName.trim(),
      });
      setNeedsInitialSetup(false);
      onProfileSynced(profile);
    } catch (err) {
      setErrorBanner({
        message: err instanceof Error ? err.message : 'Gagal membuat akun admin awal.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordReset = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    setInfoMessage(
      `Silakan hubungi administrator utama untuk mengatur ulang sandi akun ${email.trim()}.`,
    );
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#FAF8F4]">
      {/* Left Column: Architectural Editorial Showcase */}
      <div className="lg:col-span-6 relative bg-[#1C1B18] text-[#FAF8F4] overflow-hidden flex flex-col justify-between p-8 md:p-12 lg:p-14 min-h-[300px] lg:min-h-screen">
        <div className="absolute inset-0">
          <ResilientImage
            src={IMG_HERO}
            alt={`Arsitektur kawasan ${settings.developerName}`}
            className="w-full h-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1C1B18] via-[#1C1B18]/75 to-[#1C1B18]/45" />
        </div>

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {settings.logoUrl && (
              <img
                src={settings.logoUrl}
                alt={settings.developerName}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg object-cover border border-white/20 shrink-0"
              />
            )}
            <span className="text-xs font-mono text-[#D6C2A8] truncate">
              {settings.developerName} · Portal Admin
            </span>
          </div>
          <button
            type="button"
            onClick={onExitAdmin}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E5DFD5] bg-white/5 border border-white/15 rounded-lg hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Lihat Situs</span>
          </button>
        </div>

        <div className="relative z-10 my-10 lg:my-auto max-w-lg">
          <p className="text-xs font-mono text-[#D6C2A8] mb-3">
            Sistem Manajemen Properti & Prospek (NeonDB)
          </p>
          <h1 className="font-display text-4xl md:text-5xl font-semibold leading-[1.08] text-balance text-white mb-4">
            Pusat Kendali Konten & Kolaborasi Tim Pengembang
          </h1>
          <p className="text-sm md:text-base text-[#DED7CC] leading-relaxed">
            Kelola katalog unit hunian, tata letak ruangan tur virtual 360°, artikel pembaruan
            proyek, prospek kunjungan lokasi, dan hak akses staf dalam satu ruang kerja privat.
          </p>
        </div>

        <div className="relative z-10 pt-6 border-t border-white/15 grid grid-cols-3 gap-4 text-xs">
          <div>
            <span className="block font-mono text-[#D6C2A8]">01. Akses Privat</span>
            <span className="mt-1 block text-[#EFECE6]">Khusus Email Terdaftar</span>
          </div>
          <div>
            <span className="block font-mono text-[#D6C2A8]">02. Data Aman</span>
            <span className="mt-1 block text-[#EFECE6]">NeonDB PostgreSQL</span>
          </div>
          <div>
            <span className="block font-mono text-[#D6C2A8]">03. Real-Time</span>
            <span className="mt-1 block text-[#EFECE6]">Sinkronisasi Instan</span>
          </div>
        </div>
      </div>

      {/* Right Column: Email & Password Auth Gate */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10 md:p-14 bg-[#FAF8F4]">
        <div className="w-full max-w-md">
          {user && userProfile && userProfile.status === 'nonaktif' ? (
            <div className="bg-white border border-[#E3DDD3] rounded-2xl p-7 space-y-5">
              <h2 className="font-display text-3xl font-semibold text-[#1C1B18]">
                Akun Dinonaktifkan
              </h2>
              <p className="text-sm text-[#666159]">
                Akun {user.email} saat ini berstatus Nonaktif oleh Administrator.
              </p>
              <button
                type="button"
                onClick={() => onLogout?.()}
                className="w-full py-2.5 px-4 bg-[#1C1B18] text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                Keluar & Ganti Akun
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#1C1B18]">
                  {mode === 'setup'
                    ? 'Aktivasi Admin Pertama'
                    : mode === 'login'
                      ? 'Masuk ke Ruang Pengelola'
                      : 'Atur Ulang Kata Sandi'}
                </h2>
                <p className="text-sm text-[#666159] mt-1.5">
                  {mode === 'setup'
                    ? 'Belum ada akun admin. Tetapkan email dan kata sandi administrator utama untuk mengunci portal.'
                    : mode === 'login'
                      ? 'Akses khusus tim pengelola. Masukkan email dan kata sandi resmi Anda.'
                      : 'Masukkan email terdaftar untuk pemulihan.'}
                </p>
              </div>

              {sessionExpiredNotice && (
                <div className="p-3.5 bg-[#FFF8EB] border border-[#E7C68E] rounded-xl text-xs text-[#6B4A12] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{sessionExpiredNotice}</span>
                </div>
              )}

              {(syncStatus?.state === 'error' || syncStatus?.state === 'degraded') && (
                <div className="p-3.5 bg-[#FCECEB] border border-[#F2C6C2] rounded-xl text-xs text-[#B42318] flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p>
                        {syncStatus.message || 'Koneksi ke database NeonDB sedang bermasalah.'}
                      </p>
                      <p className="mt-1 font-mono tabular-nums text-[11px] text-[#8E1C13]">
                        Kode: {syncStatus.errorCode || 'DB_UNREACHABLE'}
                        {syncStatus.httpStatus ? ` · HTTP ${syncStatus.httpStatus}` : ''}
                      </p>
                    </div>
                  </div>
                  {onRetrySync && (
                    <button
                      type="button"
                      onClick={onRetrySync}
                      className="px-2.5 py-1 bg-white border border-[#F2C6C2] rounded-lg font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Coba Ulang
                    </button>
                  )}
                </div>
              )}

              {errorBanner && (
                <div className="p-3.5 bg-[#FCECEB] border border-[#F2C6C2] rounded-xl text-xs text-[#B42318] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorBanner.message}</span>
                </div>
              )}

              {infoMessage && (
                <div className="p-3.5 bg-[#E9F3EC] border border-[#B9D8C2] rounded-xl text-xs text-[#1E4F2C] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMessage}</span>
                </div>
              )}

              {mode === 'setup' ? (
                <form onSubmit={handleInitialSetup} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#1C1B18] mb-1.5">
                      Nama Administrator
                    </label>
                    <div className="relative">
                      <UserCheck className="w-4 h-4 text-[#8B857B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Admin Utama Kemala Nawasena"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-[#E3DDD3] rounded-xl text-[#1C1B18] focus:outline-none focus:border-[#9A6B3F]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#1C1B18] mb-1.5">
                      Email Administrator
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#8B857B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={PRIMARY_ADMIN_EMAIL}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-[#E3DDD3] rounded-xl text-[#1C1B18] focus:outline-none focus:border-[#9A6B3F]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#1C1B18] mb-1.5">
                      Kata Sandi Baru (min. 8 karakter)
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#8B857B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Buat kata sandi administrator"
                        className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-[#E3DDD3] rounded-xl text-[#1C1B18] focus:outline-none focus:border-[#9A6B3F]"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                        onClick={() => setShowPassword((p) => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666159] hover:text-[#1C1B18] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 px-4 bg-[#9A6B3F] text-white text-sm font-semibold rounded-xl hover:bg-[#7D5530] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting ? 'Menyimpan...' : 'Aktifkan Admin & Masuk'}
                  </button>

                  {!needsInitialSetup && (
                    <button
                      type="button"
                      onClick={() => setMode('login')}
                      className="w-full py-2 text-xs font-medium text-[#666159] hover:text-[#1C1B18] cursor-pointer"
                    >
                      Sudah punya akun? Masuk di sini
                    </button>
                  )}
                </form>
              ) : mode === 'login' ? (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#1C1B18] mb-1.5">
                      Alamat Email Admin / Staf
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#8B857B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={PRIMARY_ADMIN_EMAIL}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-[#E3DDD3] rounded-xl text-[#1C1B18] focus:outline-none focus:border-[#9A6B3F]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-[#1C1B18]">
                        Kata Sandi
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('reset');
                          setErrorBanner(null);
                          setInfoMessage('');
                        }}
                        className="text-xs font-medium text-[#9A6B3F] hover:underline cursor-pointer"
                      >
                        Lupa kata sandi?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#8B857B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Masukkan kata sandi"
                        className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-[#E3DDD3] rounded-xl text-[#1C1B18] focus:outline-none focus:border-[#9A6B3F]"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                        onClick={() => setShowPassword((p) => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666159] hover:text-[#1C1B18] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 px-4 bg-[#9A6B3F] text-white text-sm font-semibold rounded-xl hover:bg-[#7D5530] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting ? 'Memproses...' : 'Masuk ke Panel Admin'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handlePasswordReset} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#1C1B18] mb-1.5">
                      Email Terdaftar
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={PRIMARY_ADMIN_EMAIL}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E3DDD3] rounded-xl focus:outline-none focus:border-[#9A6B3F]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 px-4 bg-[#9A6B3F] text-white text-sm font-semibold rounded-xl hover:bg-[#7D5530] disabled:opacity-60 cursor-pointer"
                  >
                    Kirim Instruksi Pemulihan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setErrorBanner(null);
                      setInfoMessage('');
                    }}
                    className="w-full py-2 text-xs font-medium text-[#666159] hover:text-[#1C1B18] cursor-pointer"
                  >
                    Kembali ke Form Masuk
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
