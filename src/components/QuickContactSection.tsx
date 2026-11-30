import { CheckCircle2, Clock, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { submitInquiry } from '../lib/apiService';
import {
  formatDateDdMmmYyyy,
  formatWhatsAppDisplay,
  normalizeWhatsAppNumber,
} from '../lib/formatters';
import type { SiteSettings, Unit } from '../types';
import { MarketingAvatar } from './MarketingAvatar';

interface QuickContactSectionProps {
  settings: SiteSettings;
  units: Unit[];
  preselectedUnit?: string;
}

export function QuickContactSection({
  settings,
  units,
  preselectedUnit,
}: QuickContactSectionProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [interestedUnit, setInterestedUnit] = useState(
    preselectedUnit || units[0]?.name || 'Konsultasi Umum Kawasan',
  );
  const [hasManualUnitChoice, setHasManualUnitChoice] = useState(Boolean(preselectedUnit));
  const [preferredDate, setPreferredDate] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successId, setSuccessId] = useState('');

  useEffect(() => {
    if (preselectedUnit) {
      setInterestedUnit(preselectedUnit);
      setHasManualUnitChoice(true);
    }
  }, [preselectedUnit]);

  useEffect(() => {
    if (preselectedUnit || hasManualUnitChoice) return;
    if (units.length > 0 && !units.some((u) => u.name === interestedUnit)) {
      setInterestedUnit(units[0].name);
    }
  }, [units, preselectedUnit, hasManualUnitChoice, interestedUnit]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessId('');

    if (fullName.trim().length < 2) {
      setErrorMsg('Mohon masukkan nama lengkap minimal 2 karakter.');
      return;
    }
    if (!/^[0-9+\-\s()]{8,24}$/.test(phone.trim())) {
      setErrorMsg('Format nomor WhatsApp atau telepon belum valid (minimal 8 digit).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Mohon masukkan alamat email yang valid.');
      return;
    }
    if (message.trim().length < 3) {
      setErrorMsg('Mohon tuliskan pertanyaan atau kebutuhan kunjungan Anda.');
      return;
    }

    setSubmitting(true);
    try {
      const id = await submitInquiry({
        fullName,
        phone,
        email,
        interestedUnit,
        preferredDate: preferredDate || undefined,
        message,
      });
      setSuccessId(id);
      setFullName('');
      setPhone('');
      setEmail('');
      setPreferredDate('');
      setMessage('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat menyimpan pesan. Silakan hubungi WhatsApp resmi kami.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const waText = encodeURIComponent(
    `Halo tim ${settings.developerName}, saya tertarik berkonsultasi mengenai unit ${interestedUnit}.`,
  );
  const waHref = `https://wa.me/${settings.whatsappNumber}?text=${waText}`;

  return (
    <section id="kontak" className="py-20 md:py-24 border-t border-[#E3DDD3] bg-[#F2EFE9]/70">
      <div className="max-w-[1280px] mx-auto px-5 md:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Column: Direct Channels & Office Info */}
          <div className="lg:col-span-5 space-y-6">
            <div>
              <p className="text-xs font-mono text-[#9A6B3F] mb-2">
                06. Sistem Kontak Cepat & Kunjungan
              </p>
              <h2 className="font-display text-3xl md:text-5xl font-semibold tracking-tight text-[#1C1B18] text-balance">
                Konsultasi Privat & Survei Unit Contoh
              </h2>
              <p className="mt-3 text-base text-[#666159] leading-relaxed">
                Jadwalkan kunjungan langsung ke galeri pemasaran atau minta brosur spesifikasi,
                daftar harga terbaru, dan simulasi KPR khusus dari konsultan properti kami.
              </p>
            </div>

            <div className="space-y-4 pt-4 border-t border-[#E3DDD3] text-sm">
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-[#9A6B3F] mt-1 shrink-0" />
                <div>
                  <span className="block font-semibold text-[#1C1B18]">Galeri Pemasaran</span>
                  <span className="text-[#666159]">{settings.officeAddress}</span>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-[#9A6B3F] mt-1 shrink-0" />
                <div>
                  <span className="block font-semibold text-[#1C1B18]">Jam Operasional</span>
                  <span className="text-[#666159]">{settings.operatingHours}</span>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Phone className="w-4 h-4 text-[#9A6B3F] mt-1 shrink-0" />
                <div>
                  <span className="block font-semibold text-[#1C1B18]">WhatsApp Resmi</span>
                  <span className="font-mono text-[#666159]">+{settings.whatsappNumber}</span>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Mail className="w-4 h-4 text-[#9A6B3F] mt-1 shrink-0" />
                <div>
                  <span className="block font-semibold text-[#1C1B18]">Email Konsultasi</span>
                  <span className="text-[#666159]">{settings.contactEmail}</span>
                </div>
              </div>
            </div>

            {(settings.marketingContacts ?? []).length > 0 ? (
              <div className="pt-4 border-t border-[#E3DDD3] space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#9A6B3F]">
                    Tim Marketing Resmi
                  </h3>
                  <span className="text-[11px] text-[#666159]">
                    Klik untuk chat WhatsApp langsung
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                  {(settings.marketingContacts ?? []).map((contact) => {
                    const normalizedWa = normalizeWhatsAppNumber(contact.whatsappNumber);
                    const staffWaText = encodeURIComponent(
                      `Halo ${contact.name} (${settings.developerName}), saya tertarik berkonsultasi mengenai ${interestedUnit}.`,
                    );
                    const staffWaHref = `https://wa.me/${normalizedWa}?text=${staffWaText}`;
                    return (
                      <a
                        key={contact.id}
                        href={staffWaHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-3 p-3 bg-[#FAF8F4] border border-[#E3DDD3] rounded-xl hover:border-[#9A6B3F] hover:bg-white transition-colors group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <MarketingAvatar
                            name={contact.name}
                            photoUrl={contact.photoUrl}
                            size="md"
                          />
                          <div className="min-w-0">
                            <span className="block text-sm font-semibold text-[#1C1B18] truncate">
                              {contact.name}
                            </span>
                            <span className="block text-xs font-mono tabular-nums text-[#666159] mt-0.5">
                              {formatWhatsAppDisplay(contact.whatsappNumber)}
                            </span>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1C1B18] text-[#FAF8F4] text-[11px] font-semibold rounded-lg group-hover:bg-[#9A6B3F] transition-colors whitespace-nowrap shrink-0">
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Chat WA</span>
                        </span>
                      </a>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="pt-2">
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2.5 px-5 py-3 bg-[#1C1B18] text-[#FAF8F4] text-xs font-semibold rounded-xl hover:bg-[#33302B] transition-colors"
                >
                  <MessageCircle className="w-4 h-4 text-[#D6C2A8]" />
                  <span>Hubungi Konsultan via WhatsApp Sekarang</span>
                </a>
              </div>
            )}
          </div>

          {/* Right Column: Validated Quick Contact Form */}
          <div className="lg:col-span-7 bg-[#FAF8F4] border border-[#E3DDD3] rounded-2xl p-6 md:p-8">
            <h3 className="font-display text-2xl font-semibold text-[#1C1B18] mb-1">
              Formulir Jadwal Kunjungan & Permintaan Brosur
            </h3>
            <p className="text-xs text-[#666159] mb-6">
              Data Anda tersimpan aman dan hanya diakses oleh tim konsultan resmi {settings.developerName}.
            </p>

            {successId && (
              <div className="mb-6 p-4 bg-[#E9F3EC] border border-[#B9D8C2] rounded-xl flex items-start gap-3 text-sm text-[#1E4F2C]">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Permintaan konsultasi berhasil dicatat.</p>
                  <p className="text-xs mt-1">
                    Nomor referensi <span className="font-mono">{successId}</span>. Konsultan kami
                    akan segera menghubungi Anda melalui WhatsApp atau email.
                  </p>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="mb-6 p-4 bg-[#FCECEB] border border-[#F2C6C2] rounded-xl text-xs font-medium text-[#B42318]">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1C1B18] mb-1.5">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Contoh: Nadia Kusuma"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E3DDD3] rounded-lg text-[#1C1B18] focus:outline-none focus:border-[#9A6B3F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1C1B18] mb-1.5">
                    Nomor WhatsApp / Telepon *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0812-3456-7890"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-[#E3DDD3] rounded-lg text-[#1C1B18] focus:outline-none focus:border-[#9A6B3F]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1C1B18] mb-1.5">
                    Alamat Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E3DDD3] rounded-lg text-[#1C1B18] focus:outline-none focus:border-[#9A6B3F]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1C1B18] mb-1.5">
                    Preferensi Tanggal Kunjungan
                  </label>
                  <input
                    type="date"
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-[#E3DDD3] rounded-lg text-[#1C1B18] focus:outline-none focus:border-[#9A6B3F]"
                  />
                  {preferredDate && (
                    <p className="mt-1 text-[11px] font-mono text-[#9A6B3F]">
                      Jadwal dipilih: {formatDateDdMmmYyyy(preferredDate, preferredDate)}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C1B18] mb-1.5">
                  Unit atau Topik yang Diminati *
                </label>
                <select
                  value={interestedUnit}
                  onChange={(e) => {
                    setInterestedUnit(e.target.value);
                    setHasManualUnitChoice(true);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E3DDD3] rounded-lg text-[#1C1B18] focus:outline-none focus:border-[#9A6B3F]"
                >
                  <option value="Konsultasi Umum Kawasan">Konsultasi Umum Kawasan</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.name}>
                      {u.name} ({u.typeLabel}
                      {settings.showUnitAvailability !== false ? ` · ${u.status}` : ''})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C1B18] mb-1.5">
                  Catatan atau Pertanyaan *
                </label>
                <textarea
                  rows={3}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tuliskan rencana kunjungan, pertanyaan skema KPR, atau permintaan brosur PDF..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E3DDD3] rounded-lg text-[#1C1B18] focus:outline-none focus:border-[#9A6B3F]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto px-6 py-3 bg-[#9A6B3F] text-white text-sm font-semibold rounded-xl hover:bg-[#7D5530] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? 'Mengirim Permintaan...' : 'Kirim Permintaan Kunjungan'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
