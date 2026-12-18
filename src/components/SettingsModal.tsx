import React, { useEffect, useState } from 'react';
import { X, Link as LinkIcon, MessageCircle, Globe, Phone, RefreshCw } from 'lucide-react';
import type { AppSettings } from '../types/signal';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSave: (next: AppSettings) => void;
  onUseSampleFeed: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  onClose,
  onSave,
  onUseSampleFeed,
}) => {
  const [feedUrl, setFeedUrl] = useState(settings.feedUrl);
  const [telegramUrl, setTelegramUrl] = useState(settings.telegramUrl);
  const [websiteUrl, setWebsiteUrl] = useState(settings.websiteUrl);
  const [phoneNumber, setPhoneNumber] = useState(settings.phoneNumber);
  const [autoRefreshSeconds, setAutoRefreshSeconds] = useState(settings.autoRefreshSeconds);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setFeedUrl(settings.feedUrl);
      setTelegramUrl(settings.telegramUrl);
      setWebsiteUrl(settings.websiteUrl);
      setPhoneNumber(settings.phoneNumber);
      setAutoRefreshSeconds(settings.autoRefreshSeconds);
      setFormError(null);
    }
  }, [isOpen, settings]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedFeed = feedUrl.trim();
    const trimmedTg = telegramUrl.trim();
    const trimmedWeb = websiteUrl.trim();

    if (trimmedFeed && !/^https?:\/\//i.test(trimmedFeed)) {
      setFormError('JSON Signals URL must start with https:// or http://.');
      return;
    }
    if (trimmedTg && !/^https?:\/\//i.test(trimmedTg)) {
      setFormError('Telegram Link must start with https:// or http://.');
      return;
    }
    if (trimmedWeb && !/^https?:\/\//i.test(trimmedWeb)) {
      setFormError('Website URL must start with https:// or http://.');
      return;
    }

    onSave({
      feedUrl: trimmedFeed,
      telegramUrl: trimmedTg || 'https://t.me/',
      websiteUrl: trimmedWeb || 'https://example.com',
      phoneNumber: phoneNumber.trim(),
      autoRefreshSeconds,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="settings-modal-title" className="text-lg font-bold text-slate-900">
              Feed Settings
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure your MT5 or Deriv JSON relay endpoint and quick links.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {formError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {formError}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="feed-url-input" className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                <LinkIcon className="w-4 h-4 text-[#0F3560]" />
                JSON Signals URL
              </label>
              <button
                type="button"
                onClick={() => {
                  onUseSampleFeed();
                  onClose();
                }}
                className="text-xs font-semibold text-[#0D6EFD] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Load Sample Feed
              </button>
            </div>
            <input
              id="feed-url-input"
              type="url"
              value={feedUrl}
              onChange={(e) => setFeedUrl(e.target.value)}
              placeholder="https://your-relay.example.com/signals.json"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F3560]/20 focus:border-[#0F3560]"
            />
          </div>

          <div>
            <label htmlFor="telegram-url-input" className="text-sm font-semibold text-slate-800 flex items-center gap-1.5 mb-1.5">
              <MessageCircle className="w-4 h-4 text-[#198754]" />
              Telegram Link
            </label>
            <input
              id="telegram-url-input"
              type="url"
              value={telegramUrl}
              onChange={(e) => setTelegramUrl(e.target.value)}
              placeholder="https://t.me/yourchannel"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F3560]/20 focus:border-[#0F3560]"
            />
          </div>

          <div>
            <label htmlFor="website-url-input" className="text-sm font-semibold text-slate-800 flex items-center gap-1.5 mb-1.5">
              <Globe className="w-4 h-4 text-[#0D6EFD]" />
              Website Portal URL
            </label>
            <input
              id="website-url-input"
              type="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F3560]/20 focus:border-[#0F3560]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="phone-input" className="text-sm font-semibold text-slate-800 flex items-center gap-1.5 mb-1.5">
                <Phone className="w-4 h-4 text-[#0F3560]" />
                Contact Phone
              </label>
              <input
                id="phone-input"
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+1 555 0199"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F3560]/20 focus:border-[#0F3560]"
              />
            </div>

            <div>
              <label htmlFor="refresh-select" className="text-sm font-semibold text-slate-800 flex items-center gap-1.5 mb-1.5">
                <RefreshCw className="w-4 h-4 text-[#495057]" />
                Auto-Refresh
              </label>
              <select
                id="refresh-select"
                value={autoRefreshSeconds}
                onChange={(e) => setAutoRefreshSeconds(Number(e.target.value))}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F3560]/20 focus:border-[#0F3560]"
              >
                <option value={0}>Manual only</option>
                <option value={15}>Every 15 seconds</option>
                <option value={30}>Every 30 seconds</option>
                <option value={60}>Every 60 seconds</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-6 py-2 rounded-xl bg-[#0F3560] text-white text-sm font-semibold hover:bg-[#0B2849] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
