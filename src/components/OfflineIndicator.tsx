import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 dark:bg-amber-700 px-3.5 py-2 text-xs font-medium text-white m3-elev-3">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>当前已离线 — 本地规范可继续查看，自动审图需恢复网络连接</span>
    </div>
  );
};
