import React, { useState } from 'react';
import { Download, X, Share2, MoreVertical } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'hero';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const buttonClasses =
    variant === 'hero'
      ? 'min-h-[46px] px-5 py-2.5 rounded-xl bg-white text-[#0F3560] text-sm font-semibold hover:bg-slate-100 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer'
      : 'min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl border border-[#0F3560]/25 bg-[#0F3560]/5 text-[#0F3560] hover:bg-[#0F3560]/10 text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClasses}>
        <Download className="w-4 h-4" />
        <span>{variant === 'hero' ? 'Install App' : 'Install'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
        >
          <div className="w-full sm:max-w-sm bg-white text-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 id="install-guide-title" className="text-base font-display font-bold text-[#0F3560]">
                Install SignalPulse App
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm text-slate-700 leading-relaxed">
              {isIOS ? (
                <div className="space-y-3">
                  <p className="font-semibold text-slate-900">On iPhone / iPad (Safari):</p>
                  <ol className="space-y-2 list-decimal list-inside">
                    <li>
                      Tap the{' '}
                      <Share2 className="w-4 h-4 text-[#0D6EFD] inline align-text-bottom" />{' '}
                      <strong>Share</strong> button in Safari.
                    </li>
                    <li>
                      Scroll down and tap <strong>Add to Home Screen</strong>.
                    </li>
                    <li>
                      Tap <strong>Add</strong> — SignalPulse opens full-screen like a native app.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="font-semibold text-slate-900">On Android (Chrome) or Desktop:</p>
                  <ol className="space-y-2 list-decimal list-inside">
                    <li>
                      Open this app directly in its own Chrome tab (not inside a preview frame).
                    </li>
                    <li>
                      Tap the browser menu{' '}
                      <MoreVertical className="w-4 h-4 inline text-slate-600 align-text-bottom" />{' '}
                      (top-right).
                    </li>
                    <li>
                      Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </li>
                  </ol>
                  <p className="text-xs text-slate-500 bg-[#F3F5F8] border border-slate-200 rounded-xl p-3">
                    Once installed, SignalPulse launches standalone without browser bars and shows an offline status notice if you lose signal.
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#0F3560] text-white text-sm font-semibold hover:bg-[#0B2849] transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
