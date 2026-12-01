import { LogIn, LogOut } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';

export type ActiveSection = 'laporan' | 'rekap' | 'riwayat' | 'admin';

interface TopBarProps {
  activeSection: ActiveSection;
  onNavigate: (section: ActiveSection) => void;
}

export function TopBar({ activeSection, onNavigate }: TopBarProps) {
  const { user, logout } = useFirebase();

  const navItems: { id: ActiveSection; label: string }[] = [
    { id: 'laporan', label: 'Laporan Absensi' },
    { id: 'rekap', label: 'Rekap Anggota' },
    { id: 'riwayat', label: 'Riwayat Duty' },
    { id: 'admin', label: 'Dashboard Admin' },
  ];

  const handlePrimaryAction = async () => {
    if (user) {
      await logout();
      if (activeSection === 'admin') {
        onNavigate('laporan');
      }
    } else {
      onNavigate('admin');
    }
  };

  return (
    <header className="no-print sticky top-0 z-30 bg-[#0B2239] text-white border-b-2 border-[#C59B43]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: EMS Logo + Single-line Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('laporan')}
          className="flex items-center gap-2 sm:gap-3 min-w-0 sm:shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C59B43] rounded"
        >
          <img
            src="/assets/aistudio/logo_medis-removebg-preview_5233b44d.png"
            alt="Logo Emergency Medical Services Futuristic"
            className="w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0"
            referrerPolicy="no-referrer"
          />
          <span className="font-display text-xs sm:text-sm xl:text-base font-bold tracking-tight text-white truncate sm:whitespace-nowrap">
            Emergency Medical Services Futuristic
          </span>
        </button>

        {/* Zone 2: 4 concise single-line navigation links */}
        <nav
          aria-label="Navigasi Utama"
          className="hidden lg:flex items-center gap-5 xl:gap-6 text-sm font-medium"
        >
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C59B43] ${
                  isActive
                    ? 'border-[#C59B43] text-white font-semibold'
                    : 'border-transparent text-slate-300 hover:text-white hover:border-slate-500'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action on top-right */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handlePrimaryAction}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B2239] focus-visible:ring-[#C59B43] ${
              user
                ? 'bg-white/10 text-white hover:bg-white/20 border border-white/20'
                : 'bg-[#B91C1C] text-white hover:bg-[#991B1B]'
            }`}
          >
            {user ? (
              <>
                <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Keluar</span>
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Login Atasan</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Compact mobile & tablet navigation row */}
      <nav
        aria-label="Navigasi Mobile"
        className="flex lg:hidden items-center gap-4 px-4 pb-2.5 overflow-x-auto text-xs font-medium border-t border-white/10 pt-2"
      >
        {navItems.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`whitespace-nowrap shrink-0 pb-1 border-b-2 transition-colors ${
                isActive
                  ? 'border-[#C59B43] text-white font-semibold'
                  : 'border-transparent text-slate-300'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
