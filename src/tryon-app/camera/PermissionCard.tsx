import React from 'react';
import { Camera, ShieldCheck, AlertCircle, RefreshCw, Lock, Sparkles } from 'lucide-react';
import { useCameraStore } from './cameraStore';

export const PermissionCard: React.FC = () => {
  const { permissionStatus, errorMessage, startCamera } = useCameraStore();

  const handleRequestCamera = () => {
    startCamera();
  };

  if (permissionStatus === 'denied') {
    return (
      <div className="flex flex-col items-center justify-center p-6 text-center h-full m-3 rounded-2xl studio-glass border-red-500/20">
        <div className="w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400 mb-4 shadow-lg shadow-red-500/10">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-white mb-1.5">Camera Access Blocked</h3>
        <p className="text-xs text-slate-400 max-w-xs mb-4 leading-relaxed">
          {errorMessage || 'Stylera needs camera access to render garments on you in real time.'}
        </p>

        <div className="bg-black/40 border border-white/10 rounded-xl p-3.5 text-left text-[11px] text-slate-300 mb-5 max-w-xs space-y-1.5 w-full">
          <div className="font-semibold text-pink-400 text-xs mb-1">How to allow access</div>
          <div>1. Click the lock / camera icon in Chrome&apos;s address bar.</div>
          <div>2. Switch <strong className="text-white">Camera</strong> to <strong className="text-white">Allow</strong>.</div>
          <div>3. Click Retry Camera below.</div>
        </div>

        <button
          onClick={handleRequestCamera}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white font-semibold text-xs shadow-lg shadow-pink-500/25 transition-all hover:scale-[1.02] active:scale-[0.98]"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry Camera</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center p-6 text-center h-full m-3 rounded-2xl studio-glass relative overflow-hidden">
      {/* Subtle top-left & bottom-right studio glow */}
      <div className="absolute -top-16 -right-16 w-40 h-40 rounded-full bg-pink-500/15 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-16 -left-16 w-40 h-40 rounded-full bg-purple-600/15 blur-3xl pointer-events-none" />

      <div className="relative mb-5 animate-float">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-pink-500 via-rose-500 to-purple-600 flex items-center justify-center text-white shadow-2xl shadow-pink-500/30 ring-1 ring-white/20">
          <Camera className="w-7 h-7" />
        </div>
        <div
          className="absolute -bottom-1.5 -right-1.5 bg-emerald-500 rounded-full p-1 border-2 border-[#0b0d15] shadow-md"
          title="100% On-Device Privacy"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-white" />
        </div>
      </div>

      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-pink-500/10 border border-pink-500/20 text-pink-300 text-[10px] font-semibold mb-2.5">
        <Sparkles className="w-3 h-3" />
        <span>Real-Time Virtual Fitting Room</span>
      </div>

      <h3 className="text-lg font-bold text-white tracking-tight mb-1.5">Enable Real-Time Try-On</h3>
      <p className="text-xs text-slate-400 max-w-[270px] mb-5 leading-relaxed">
        Step in front of your webcam and drag any sunglasses, tops, or footwear from any store to wear them live.
      </p>

      {/* Privacy guarantee highlight */}
      <div className="flex items-start gap-2.5 bg-emerald-500/[0.06] border border-emerald-500/20 rounded-xl p-3 text-left text-[11px] text-emerald-200/90 mb-6 max-w-xs w-full">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold block text-emerald-300">100% Private &amp; On-Device</span>
          <span className="text-emerald-200/75 leading-snug block mt-0.5">
            Video frames run locally in WebGL and never leave your browser.
          </span>
        </div>
      </div>

      {errorMessage && (
        <div className="flex items-center gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl p-2.5 mb-4 max-w-xs w-full">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
          <span className="text-left">{errorMessage}</span>
        </div>
      )}

      <button
        onClick={handleRequestCamera}
        disabled={permissionStatus === 'requesting'}
        className="flex items-center justify-center gap-2 w-full max-w-[240px] px-6 py-3 rounded-xl bg-gradient-to-r from-pink-500 via-rose-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white font-semibold text-xs shadow-xl shadow-pink-500/25 ring-1 ring-white/20 transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50"
      >
        {permissionStatus === 'requesting' ? (
          <>
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Starting Studio Camera...</span>
          </>
        ) : (
          <>
            <Camera className="w-4 h-4" />
            <span>Enable Camera</span>
          </>
        )}
      </button>
    </div>
  );
};
