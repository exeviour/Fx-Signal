import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-[#D4A853]/50 bg-[#161B26] px-3.5 py-2 text-xs font-semibold text-[#F4F1EA] shadow-xl"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#D4A853]" />
      <span>Offline Mode — Showing cached app shell</span>
    </div>
  );
};
