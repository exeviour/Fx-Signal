import React, { useState } from 'react';
import { X, CheckCircle2, AlertCircle, RefreshCw, Send } from 'lucide-react';
import type { FeedSourceMode, IntegrationsStatus } from '../types/signal';
import { readJsonSafe } from '../utils/url';

interface ProfileModalProps {
  isOpen: boolean;
  feedMode: FeedSourceMode;
  integrations: IntegrationsStatus;
  testingTelegram: boolean;
  onClose: () => void;
  onLoadDerivFeed: () => void;
  onTestTelegram: () => void;
  onRefreshStatus: () => Promise<void>;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  feedMode,
  integrations,
  testingTelegram,
  onClose,
  onLoadDerivFeed,
  onTestTelegram,
  onRefreshStatus,
}) => {
  const [checkingAccount, setCheckingAccount] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [accountMessage, setAccountMessage] = useState<string | null>(null);
  const [accountOk, setAccountOk] = useState<boolean | null>(null);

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

  const needsSecrets = !integrations.derivConfigured || !integrations.telegramConfigured;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-[#11151D] text-[#F4F1EA] rounded-t-3xl sm:rounded-2xl border border-[#232A38] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E2533]">
          <div>
            <h2 id="profile-modal-title" className="text-lg font-display font-bold text-[#F4F1EA]">
              Deriv &amp; Telegram Connections
            </h2>
            <p className="text-xs text-[#8B95A7] mt-0.5">
              Server-side credentials keep your tokens protected outside the browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account status"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#8B95A7] hover:text-[#F4F1EA] hover:bg-[#161B26] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          <div className="p-4 rounded-xl border border-[#1E2533] bg-[#0D1017] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#8B95A7]">Active Signal Source</span>
              {feedMode === 'deriv' ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#22C55E]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Deriv Live Market
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4A853]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Sample MT5 Feed
                </span>
              )}
            </div>

            <div className="pt-2.5 border-t border-[#1E2533] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#CBD5E1]">Deriv API Secrets</span>
                {integrations.derivConfigured ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#22C55E]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Configured
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#D4A853]">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Missing in Host Secrets
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#CBD5E1]">Telegram Bot Secrets</span>
                {integrations.telegramConfigured ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#22C55E]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Configured
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#D4A853]">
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
                className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-[#2A3346] bg-[#161B26] text-xs font-semibold text-[#F4F1EA] hover:border-[#D4A853] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? 'animate-spin' : ''}`} />
                {refreshingStatus ? 'Refreshing...' : 'Check Secrets'}
              </button>
              <button
                type="button"
                onClick={handleCheckDerivAccount}
                disabled={checkingAccount}
                className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-[#2A3346] bg-[#161B26] text-xs font-semibold text-[#F4F1EA] hover:border-[#D4A853] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingAccount ? 'animate-spin' : ''}`} />
                {checkingAccount ? 'Checking...' : 'Verify Deriv Account'}
              </button>
              <button
                type="button"
                onClick={onTestTelegram}
                disabled={testingTelegram}
                className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#D4A853] text-[#090B0F] text-xs font-semibold hover:bg-[#E2BA6B] disabled:opacity-45 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {testingTelegram ? 'Sending...' : 'Test Telegram'}
              </button>
            </div>

            {accountMessage && (
              <p
                className={`text-xs font-medium leading-relaxed ${
                  accountOk ? 'text-[#22C55E]' : 'text-[#EF4444]'
                }`}
              >
                {accountMessage}
              </p>
            )}
          </div>

          {needsSecrets && (
            <div className="p-4 rounded-xl border border-[#D4A853]/35 bg-[#161B26] space-y-2">
              <h3 className="text-sm font-display font-bold text-[#F4F1EA]">
                Where to add your tokens &amp; Telegram ID
              </h3>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                For security, API keys and bot tokens are never entered inside the installed app page. Add these four environment variables on your host:
              </p>
              <ul className="text-xs text-[#E9DFC8] space-y-1 pt-0.5 list-disc list-inside">
                <li>
                  <strong>AI Studio:</strong> Settings → Secrets → Apply changes
                </li>
                <li>
                  <strong>Vercel:</strong> Project Settings → Environment Variables → Save →{' '}
                  <strong>Redeploy</strong>
                </li>
              </ul>
              <ul className="text-xs font-mono text-[#D4A853] space-y-1 pt-1">
                <li>TELEGRAM_BOT_TOKEN</li>
                <li>TELEGRAM_CHAT_ID</li>
                <li>DERIV_API_TOKEN</li>
                <li>DERIV_APP_ID</li>
              </ul>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#1E2533]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold text-[#9AA4B8] hover:text-[#F4F1EA] hover:bg-[#161B26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onLoadDerivFeed();
              }}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#D4A853] text-[#090B0F] text-sm font-semibold hover:bg-[#E2BA6B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sync Deriv Live
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
