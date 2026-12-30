import React, { useEffect, useState } from 'react';
import {
  X,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Send,
  Globe,
  Phone,
  MessageSquare,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';
import type { FeedSourceMode, IntegrationsStatus } from '../types/signal';
import { readJsonSafe, sanitizeExternalHttpUrl, sanitizeTelHref } from '../utils/url';

export type AccountModalTab = 'connections' | 'contact';

interface ProfileModalProps {
  isOpen: boolean;
  initialTab?: AccountModalTab;
  feedMode: FeedSourceMode;
  integrations: IntegrationsStatus;
  testingTelegram: boolean;
  onClose: () => void;
  onLoadDerivFeed: () => void;
  onTestTelegram: () => void;
  onRefreshStatus: () => Promise<void>;
}

const CONTACT_WEBSITE = 'https://signalpulse-tau.vercel.app';
const CONTACT_PHONE = '+263778222492';
const CONTACT_TELEGRAM_HANDLE = '@pushsingnals';
const CONTACT_TELEGRAM_URL = 'https://t.me/pushsingnals';
const CONTACT_WHATSAPP_URL = 'https://wa.me/263778222492';

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  initialTab = 'connections',
  feedMode,
  integrations,
  testingTelegram,
  onClose,
  onLoadDerivFeed,
  onTestTelegram,
  onRefreshStatus,
}) => {
  const [activeTab, setActiveTab] = useState<AccountModalTab>(initialTab);
  const [checkingAccount, setCheckingAccount] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [accountMessage, setAccountMessage] = useState<string | null>(null);
  const [accountOk, setAccountOk] = useState<boolean | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [initialTab, isOpen]);

  if (!isOpen) return null;

  const handleCheckDerivAccount = async () => {
    setCheckingAccount(true);
    setAccountMessage(null);
    setAccountOk(null);
    try {
      const res = await fetch('/api/deriv/account');
      const data = await readJsonSafe<{
        connected?: boolean;
        error?: string;
        accounts?: unknown;
      }>(res);
      if (!res.ok || !data.connected) {
        setAccountOk(false);
        setAccountMessage(data.error || `HTTP ${res.status}`);
      } else {
        const count = Array.isArray(data.accounts) ? data.accounts.length : 1;
        setAccountOk(true);
        setAccountMessage(`Deriv account connected (${count} account profile${count === 1 ? '' : 's'} verified).`);
      }
    } catch (err) {
      setAccountOk(false);
      setAccountMessage(err instanceof Error ? err.message : 'Unable to reach Deriv account endpoint.');
    } finally {
      setCheckingAccount(false);
    }
  };

  const handleRefreshSecretsStatus = async () => {
    setRefreshingStatus(true);
    try {
      await onRefreshStatus();
    } finally {
      setRefreshingStatus(false);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const safeWebsiteUrl = sanitizeExternalHttpUrl(CONTACT_WEBSITE);
  const safeTelegramUrl = sanitizeExternalHttpUrl(CONTACT_TELEGRAM_URL);
  const safeWhatsAppUrl = sanitizeExternalHttpUrl(CONTACT_WHATSAPP_URL);
  const safeTelHref = sanitizeTelHref(CONTACT_PHONE);
  const needsSecrets = !integrations.derivConfigured || !integrations.telegramConfigured;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white text-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="profile-modal-title" className="text-lg font-display font-bold text-slate-900">
              Account &amp; Support
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage Deriv &amp; Telegram links or reach SignalPulse support directly.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented Modal Switcher */}
        <div className="px-6 pt-4">
          <div
            className="grid grid-cols-2 gap-1.5 p-1 bg-[#F3F5F8] border border-slate-200 rounded-xl"
            role="tablist"
            aria-label="Account sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'connections'}
              onClick={() => setActiveTab('connections')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'connections'
                  ? 'bg-[#0F3560] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Connections
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'contact'}
              onClick={() => setActiveTab('contact')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'contact'
                  ? 'bg-[#0F3560] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Get in Touch
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {activeTab === 'connections' ? (
            <>
              <div className="p-4 rounded-xl border border-slate-200 bg-[#F3F5F8] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500">Active Signal Source</span>
                  {feedMode === 'deriv' ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#198754]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Deriv Live Market
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D6EFD]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Sample MT5 Feed
                    </span>
                  )}
                </div>

                <div className="pt-2.5 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Deriv API Secrets</span>
                    {integrations.derivConfigured ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#198754]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Configured
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Missing in Host Secrets
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Telegram Bot Secrets</span>
                    {integrations.telegramConfigured ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#198754]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Configured
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Missing in Host Secrets
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRefreshSecretsStatus}
                    disabled={refreshingStatus}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? 'animate-spin' : ''}`} />
                    {refreshingStatus ? 'Refreshing...' : 'Check Secrets'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCheckDerivAccount}
                    disabled={checkingAccount}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingAccount ? 'animate-spin' : ''}`} />
                    {checkingAccount ? 'Checking...' : 'Verify Deriv Account'}
                  </button>
                  <button
                    type="button"
                    onClick={onTestTelegram}
                    disabled={testingTelegram}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#0D6EFD] text-white text-xs font-semibold hover:bg-[#0B5ED7] disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {testingTelegram ? 'Sending...' : 'Test Telegram'}
                  </button>
                </div>

                {accountMessage && (
                  <p
                    className={`text-xs font-medium leading-relaxed ${
                      accountOk ? 'text-[#198754]' : 'text-red-700'
                    }`}
                  >
                    {accountMessage}
                  </p>
                )}
              </div>

              {needsSecrets && (
                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 space-y-2">
                  <h3 className="text-sm font-display font-bold text-amber-950">
                    Where to add your tokens &amp; Telegram ID
                  </h3>
                  <p className="text-xs text-amber-900 leading-relaxed">
                    For security, API keys and bot tokens are never entered inside the installed app page. Add these four environment variables on your host:
                  </p>
                  <ul className="text-xs text-amber-950 space-y-1 pt-0.5 list-disc list-inside">
                    <li>
                      <strong>AI Studio:</strong> Settings → Secrets → Apply changes
                    </li>
                    <li>
                      <strong>Vercel:</strong> Project Settings → Environment Variables → Save →{' '}
                      <strong>Redeploy</strong>
                    </li>
                  </ul>
                  <ul className="text-xs font-mono text-amber-950 space-y-1 pt-1">
                    <li>TELEGRAM_BOT_TOKEN</li>
                    <li>TELEGRAM_CHAT_ID</li>
                    <li>DERIV_API_TOKEN</li>
                    <li>DERIV_APP_ID</li>
                  </ul>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              {/* Contact Channels Directory */}
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl overflow-hidden bg-white">
                {/* Website */}
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#0F3560]/10 text-[#0F3560] flex items-center justify-center shrink-0">
                      <Globe className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500">Official Website</p>
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        signalpulse-tau.vercel.app
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopy('website', CONTACT_WEBSITE)}
                      aria-label="Copy website link"
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      {copiedKey === 'website' ? (
                        <Check className="w-4 h-4 text-[#198754]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    {safeWebsiteUrl && (
                      <a
                        href={safeWebsiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0F3560] text-white text-xs font-semibold hover:bg-[#0B2849] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        Visit
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Telegram Channel */}
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#0D6EFD]/10 text-[#0D6EFD] flex items-center justify-center shrink-0">
                      <Send className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500">Telegram Channel</p>
                      <p className="text-sm font-semibold font-mono text-slate-900 truncate">
                        {CONTACT_TELEGRAM_HANDLE}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopy('telegram', CONTACT_TELEGRAM_HANDLE)}
                      aria-label="Copy Telegram handle"
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      {copiedKey === 'telegram' ? (
                        <Check className="w-4 h-4 text-[#198754]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    {safeTelegramUrl && (
                      <a
                        href={safeTelegramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0D6EFD] text-white text-xs font-semibold hover:bg-[#0B5ED7] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        Open Telegram
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Phone / WhatsApp */}
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#198754]/10 text-[#198754] flex items-center justify-center shrink-0">
                      <Phone className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500">Phone &amp; WhatsApp</p>
                      <p className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                        {CONTACT_PHONE}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => void handleCopy('phone', CONTACT_PHONE)}
                      aria-label="Copy phone number"
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      {copiedKey === 'phone' ? (
                        <Check className="w-4 h-4 text-[#198754]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    {safeTelHref && (
                      <a
                        href={safeTelHref}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Call
                      </a>
                    )}
                    {safeWhatsAppUrl && (
                      <a
                        href={safeWhatsAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#198754] text-white hover:bg-[#157347] text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Support Hours */}
              <div className="p-4 rounded-2xl border border-slate-200 bg-[#F3F5F8] space-y-2.5">
                <p className="text-xs font-semibold text-slate-700">Support Availability</p>
                <div className="divide-y divide-slate-200 text-xs">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-600">Monday – Friday</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      07:00 – 20:00 CAT
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-600">Saturday</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      07:00 – 14:00 CAT
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-600">Telegram Live Alerts</span>
                    <span className="font-mono font-semibold text-[#198754]">24/7 Active</span>
                  </div>
                </div>
              </div>
            </div>
          )}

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
                onLoadDerivFeed();
              }}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#198754] text-white text-sm font-semibold hover:bg-[#157347] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sync Deriv Live
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
