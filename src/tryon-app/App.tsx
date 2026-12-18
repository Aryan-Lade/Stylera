import React, { useEffect, useState } from 'react';
import { ShieldCheck, Sparkles, X, Minimize2, Maximize2, HelpCircle } from 'lucide-react';
import { APP_CONFIG } from '../shared/constants';
import { useCameraStore } from './camera/cameraStore';
import { PermissionCard } from './camera/PermissionCard';
import { CameraViewport } from './camera/CameraViewport';
import { DropZone } from './ui/DropZone';
import { OutfitTray } from './ui/OutfitTray';
import { useGarmentStore } from './garments/garmentStore';
import { OnboardingModal } from './ui/OnboardingModal';

export const App: React.FC = () => {
  const { stream, permissionStatus, stopCamera } = useCameraStore();
  const { items, ingestItemFromUrl } = useGarmentStore();
  const [isMinimized, setIsMinimized] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(() => {
    return !localStorage.getItem('stylera_onboarding_completed');
  });

  const handleCompleteOnboarding = () => {
    localStorage.setItem('stylera_onboarding_completed', 'true');
    setShowOnboarding(false);
  };

  // Notify parent window when modal is closed
  const handleClose = () => {
    stopCamera();
    window.parent.postMessage({ type: 'STYLERIA_CLOSE_MODAL' }, '*');
  };

  const handleToggleMinimize = () => {
    const nextMinimized = !isMinimized;
    setIsMinimized(nextMinimized);
    window.parent.postMessage({ type: 'STYLERIA_TOGGLE_MINIMIZE', minimized: nextMinimized }, '*');
  };

  // Listen for parent messages (context menu, hover button, drag & drop)
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'STYLERIA_PARENT_CLOSED') {
        stopCamera();
      } else if (event.data?.type === 'INGEST_IMAGE_URL') {
        const payload = event.data.payload || { imageUrl: event.data.url };
        if (payload?.imageUrl) {
          ingestItemFromUrl(payload);
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [stopCamera, ingestItemFromUrl]);

  return (
    <div
      className={`flex flex-col h-screen w-full bg-[#07080d] text-slate-100 relative ${
        isMinimized ? 'overflow-hidden' : ''
      }`}
    >
      {/* Ambient studio glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-28 -left-24 w-64 h-64 rounded-full bg-pink-600/10 blur-[80px]" />
        <div className="absolute -bottom-28 -right-24 w-64 h-64 rounded-full bg-purple-600/10 blur-[80px]" />
      </div>

      {/* Top Studio Header Bar */}
      <header className="flex items-center justify-between px-3.5 py-2 bg-[#0b0d15]/90 backdrop-blur-xl border-b border-white/[0.07] select-none z-20">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-pink-500 via-rose-500 to-purple-600 flex items-center justify-center shadow-md shadow-pink-500/20 ring-1 ring-white/20">
            <Sparkles className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="font-bold text-[13px] tracking-tight text-white">
            {APP_CONFIG.appName}
          </span>
          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-white/[0.06] text-pink-300 border border-white/10 font-medium tracking-wide">
            Studio
          </span>
        </div>

        <div className="flex items-center gap-1">
          {/* Privacy badge */}
          <div
            className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[10px] font-medium mr-0.5"
            title={APP_CONFIG.badgeText}
          >
            <ShieldCheck className="w-3 h-3 text-emerald-400" />
            <span>On-Device</span>
          </div>

          <button
            onClick={() => setShowOnboarding(true)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors"
            title="How to use Stylera"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={handleToggleMinimize}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors"
            title={isMinimized ? 'Expand' : 'Minimize'}
          >
            {isMinimized ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
          </button>

          <button
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors"
            title="Close Stylera"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      {!isMinimized && (
        <main className="flex-1 relative overflow-hidden flex flex-col">
          {stream && permissionStatus === 'granted' ? (
            <DropZone>
              <CameraViewport>
                <OutfitTray />
              </CameraViewport>
            </DropZone>
          ) : (
            <PermissionCard />
          )}
        </main>
      )}

      {/* Sleek Studio Footer Bar */}
      <footer className="px-3.5 py-1.5 bg-[#0b0d15]/90 backdrop-blur-xl border-t border-white/[0.06] text-[10px] text-slate-400 flex items-center justify-between select-none z-20">
        <span className="flex items-center gap-1.5 font-medium">
          <span
            className={`w-1.5 h-1.5 rounded-full inline-block ${
              stream ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-slate-500'
            }`}
          />
          {stream ? (
            <span className="text-slate-300">
              {items.length} {items.length === 1 ? 'item' : 'items'} active
            </span>
          ) : (
            'Mirror Standby'
          )}
        </span>
        <span className="truncate text-slate-500">{APP_CONFIG.badgeText}</span>
      </footer>

      {/* Onboarding Tutorial Modal */}
      {showOnboarding && <OnboardingModal onComplete={handleCompleteOnboarding} />}
    </div>
  );
};
