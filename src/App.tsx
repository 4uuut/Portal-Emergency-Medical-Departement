/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MemberPortal } from './components/MemberPortal';
import { type ActiveSection, TopBar } from './components/TopBar';
import { FirebaseProvider } from './context/FirebaseContext';

function getInitialSectionFromUrl(): ActiveSection {
  if (typeof window === 'undefined') return 'laporan';
  const param = new URLSearchParams(window.location.search).get('section');
  if (
    param === 'laporan' ||
    param === 'rekap' ||
    param === 'riwayat' ||
    param === 'admin'
  ) {
    return param;
  }
  return 'laporan';
}

function AppShell() {
  const [activeSection, setActiveSection] = useState<ActiveSection>(
    getInitialSectionFromUrl,
  );

  const handleNavigate = (next: ActiveSection) => {
    setActiveSection(next);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('section', next);
      window.history.replaceState({}, '', `${url.pathname}${url.search}`);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7FB] text-slate-900 relative isolate">
      {/* Atmospheric EMS hospital canvas backdrop */}
      <div
        aria-hidden="true"
        className="no-print pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-gradient-to-b from-[#EEF3FA] via-[#F4F7FB] to-[#EBF0F7]"
      >
        <img
          src="/src/assets/images/ems_futuristic_backdrop_1796061262083.jpg"
          alt=""
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className="w-full h-full object-cover object-center opacity-[0.07] select-none"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#F4F7FB]/40 via-[#F4F7FB]/80 to-[#F4F7FB]/95" />
      </div>

      <TopBar activeSection={activeSection} onNavigate={handleNavigate} />

      <div className="flex-1">
        {activeSection === 'admin' ? (
          <AdminDashboard onNavigate={handleNavigate} />
        ) : (
          <MemberPortal section={activeSection} onNavigate={handleNavigate} />
        )}
      </div>

      <footer className="no-print border-t border-slate-200 bg-white/95 backdrop-blur-xs mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/aistudio/logo_medis-removebg-preview_5233b44d.png"
              alt="Logo Emergency Medical Services Futuristic"
              className="w-6 h-6 object-contain shrink-0"
              referrerPolicy="no-referrer"
            />
            <span>
              Emergency Medical Services Futuristic · Portal Absensi &
              Rekapitulasi Duty Medis
            </span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => handleNavigate('laporan')}
              className="hover:text-slate-900 transition-colors"
            >
              Laporan Absensi
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('rekap')}
              className="hover:text-slate-900 transition-colors"
            >
              Rekap Anggota
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              className="hover:text-slate-900 transition-colors"
            >
              Dashboard Admin
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <AppShell />
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
