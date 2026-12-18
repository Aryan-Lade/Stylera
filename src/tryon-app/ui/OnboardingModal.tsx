import React, { useState } from 'react';
import { Camera, Sparkles, Move, CheckCircle2, ArrowRight } from 'lucide-react';

interface OnboardingModalProps {
  onComplete: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ onComplete }) => {
  const [step, setStep] = useState(0);

  const steps = [
    {
      title: 'Step 1: Grant Camera Access',
      desc: 'Stylera transforms your webcam into a real-time smart mirror. Your camera stream stays 100% private on your device.',
      icon: Camera,
      badge: '100% On-Device Privacy',
    },
    {
      title: 'Step 2: Drag, Drop, or Upload',
      desc: 'Drag any product photo from Myntra, Amazon, or Ajio — or upload a local image. Stylera auto-detects category and strips the background.',
      icon: Move,
      badge: 'Smart Cutout Engine',
    },
    {
      title: 'Step 3: Live 3D & Neural Try-On',
      desc: 'Move naturally! Switch between instant 3D Mesh and generative Neural V-TON, layer items together, and capture side-by-side snapshots.',
      icon: Sparkles,
      badge: 'Dual-Engine Studio',
    },
  ];

  const currentStep = steps[step];
  const IconComponent = currentStep.icon;

  const handleNext = () => {
    if (step < steps.length - 1) {
      setStep(step + 1);
    } else {
      onComplete();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 select-none">
      <div className="studio-glass-strong rounded-2xl p-6 max-w-sm w-full text-center shadow-2xl relative overflow-hidden">
        <div className="absolute -top-14 -left-14 w-36 h-36 bg-pink-500/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-14 -right-14 w-36 h-36 bg-purple-500/20 rounded-full blur-3xl pointer-events-none" />

        {/* Step Indicator */}
        <div className="flex justify-center gap-1.5 mb-5">
          {steps.map((_, idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                idx === step
                  ? 'w-8 bg-gradient-to-r from-pink-500 to-purple-500'
                  : 'w-2 bg-white/15'
              }`}
            />
          ))}
        </div>

        {/* Visual Icon */}
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-pink-500 via-rose-500 to-purple-600 flex items-center justify-center text-white mx-auto mb-4 shadow-xl shadow-pink-500/25 ring-1 ring-white/20">
          <IconComponent className="w-7 h-7" />
        </div>

        <div className="inline-block px-2.5 py-0.5 rounded-full bg-pink-500/15 border border-pink-500/25 text-pink-300 text-[10px] font-semibold mb-2.5">
          {currentStep.badge}
        </div>

        <h3 className="text-base font-bold text-white tracking-tight mb-1.5">{currentStep.title}</h3>
        <p className="text-xs text-slate-300/90 leading-relaxed mb-6">{currentStep.desc}</p>

        <div className="flex items-center justify-between pt-3 border-t border-white/10">
          <button
            onClick={onComplete}
            className="text-xs text-slate-400 hover:text-white transition-colors px-2 py-1"
          >
            Skip Tutorial
          </button>

          <button
            onClick={handleNext}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white font-semibold text-xs shadow-lg shadow-pink-500/25 transition-all hover:scale-[1.03] active:scale-[0.97]"
          >
            <span>{step === steps.length - 1 ? 'Get Started' : 'Next'}</span>
            {step === steps.length - 1 ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <ArrowRight className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
