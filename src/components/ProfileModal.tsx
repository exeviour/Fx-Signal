import React from 'react';
import { X, Settings, CheckCircle2, AlertCircle } from 'lucide-react';
import type { AppSettings } from '../types/signal';

interface ProfileModalProps {
  isOpen: boolean;
  settings: AppSettings;
  isSampleActive: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
}

const SAMPLE_SCHEMA = `[
  {
    "side": "BUY",
    "symbol": "Volatility 75 Index",
    "entry": "248910.45",
    "sl": "246400.00",
    "tp": "254800.00",
    "status": "OPEN"
  }
]`;

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  settings,
  isSampleActive,
  onClose,
  onOpenSettings,
}) => {
  if (!isOpen) return null;

  const hasCustomUrl = Boolean(settings.feedUrl.trim());

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="profile-modal-title" className="text-lg font-bold text-slate-900">
              Account &amp; Feeds
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              MT5 / Deriv JSON relay profile and supported payload format.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          <div className="p-4 rounded-xl border border-slate-200 bg-[#F3F5F8] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Feed Connection</span>
              {hasCustomUrl ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#198754]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Custom HTTPS URL Configured
                </span>
              ) : isSampleActive ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D6EFD]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Sample MT5 Feed Loaded
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Not Configured
                </span>
              )}
            </div>

            <div className="text-xs font-mono text-slate-700 break-all">
              {settings.feedUrl || (isSampleActive ? '/api/sample-feed (Sample Preview)' : 'Configure your MT5/relay feed URL in Settings.')}
            </div>

            <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600">
              <div className="truncate">
                <span className="font-semibold text-slate-800">Telegram:</span> {settings.telegramUrl}
              </div>
              <div className="truncate">
                <span className="font-semibold text-slate-800">Portal:</span> {settings.websiteUrl}
              </div>
              <div className="truncate sm:col-span-2">
                <span className="font-semibold text-slate-800">Contact:</span>{' '}
                {settings.phoneNumber || 'Not set'}
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-1.5">
              Expected JSON Relay Schema
            </h3>
            <p className="text-xs text-slate-600 mb-2.5 leading-relaxed">
              Your endpoint can return either a JSON array or an object containing a{' '}
              <code className="font-mono text-slate-800">signals</code> array with the fields below.
            </p>
            <pre className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
              {SAMPLE_SCHEMA}
            </pre>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0F3560] text-white text-sm font-semibold hover:bg-[#0B2849] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
              Edit Feed Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
