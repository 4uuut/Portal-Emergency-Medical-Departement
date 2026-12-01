import { Stethoscope } from 'lucide-react';
import type { SupervisorRank } from '../types/attendance';

export function RankIndicator({ rank }: { rank: SupervisorRank }) {
  let colorClass = 'text-red-700';
  if (rank === 'Wakil Kepala Rumah Sakit') {
    colorClass = 'text-blue-700';
  } else if (
    rank === 'Konsultan Medis Utama' ||
    rank === 'Konsultan Medis Utama ( Trial )'
  ) {
    colorClass = 'text-emerald-700';
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${colorClass}`}
    >
      <Stethoscope className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{rank}</span>
    </span>
  );
}
