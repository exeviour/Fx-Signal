import React, { useState } from 'react';
import { X, Copy, Check, ArrowUpRight, ArrowDownRight, Send } from 'lucide-react';
import type { TradingSignal } from '../types/signal';
import {
  computeRiskReward,
  formatMt5Timeframe,
  formatRelativeTime,
  formatSignalCardText,
  resolveSignalTargets,
} from '../utils/url';

interface SignalDetailModalProps {
  signal: TradingSignal | null;
  sendingTelegram: boolean;
  onSendTelegram: (signal: TradingSignal) => void;
  onClose: () => void;
}

export const SignalDetailModal: React.FC<SignalDetailModalProps> = ({
  signal,
  sendingTelegram,
  onSendTelegram,
  onClose,
}) => {
  const [copiedField, setCopiedField] = useState<string | null>(null);

  if (!signal) return null;

  const isBuy = signal.side.toUpperCase().includes('BUY') || signal.side.toUpperCase().includes('CALL');
  const targets = resolveSignalTargets(signal);
  const rrRatio = computeRiskReward(signal.entry, signal.sl, targets.tp2);
  const tfLabel = formatMt5Timeframe(signal.timeframe);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  const fullSummary = formatSignalCardText(signal);

  const rows = [
    { key: 'entry', label: 'Entry Price', val: String(signal.entry), tone: 'text-[#F4F1EA]' },
    { key: 'tp1', label: 'TP 1', val: targets.tp1, tone: 'text-[#22C55E]' },
    { key: 'tp2', label: 'TP 2', val: targets.tp2, tone: 'text-[#22C55E]' },
    { key: 'sl', label: 'SL', val: String(signal.sl), tone: 'text-[#EF4444]' },
  ];

  if (signal.hitPrice !== undefined) {
    rows.push({
      key: 'hit',
      label: signal.hitLevel ? `${signal.hitLevel} Hit Price` : 'Hit Price',
      val: String(signal.hitPrice),
      tone: 'text-[#D4A853]',
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signal-detail-title"
    >
      <div className="w-full sm:max-w-md bg-[#11151D] text-[#F4F1EA] rounded-t-3xl sm:rounded-2xl border border-[#232A38] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E2533]">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#8B95A7]">
              <span>{signal.market || 'Live Relay'}</span>
              {tfLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#CBD5E1]">{tfLabel}</span>
                </>
              )}
              {signal.timestamp && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatRelativeTime(signal.timestamp)}</span>
                </>
              )}
            </div>
            <h2
              id="signal-detail-title"
              className="text-lg font-display font-bold text-[#F4F1EA] mt-0.5 flex items-center gap-2"
            >
              {signal.symbol}
              <span
                className={`inline-flex items-center gap-1 text-sm font-semibold ${
                  isBuy ? 'text-[#22C55E]' : 'text-[#EF4444]'
                }`}
              >
                {isBuy ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
                {signal.side}
              </span>
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close signal details"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#8B95A7] hover:text-[#F4F1EA] hover:bg-[#161B26] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Exact Telegram Message Preview */}
          <div className="bg-[#090B0F] border border-[#1E2533] rounded-2xl p-4">
            <p className="text-xs font-medium text-[#8B95A7] mb-2">Telegram Message Preview</p>
            <pre className="font-sans text-[15px] leading-snug text-[#F4F1EA] whitespace-pre-wrap">
              {fullSummary}
            </pre>
          </div>

          <div className="divide-y divide-[#1E2533] border border-[#1E2533] rounded-xl overflow-hidden">
            {rows.map((row) => (
              <div key={row.key} className="flex items-center justify-between px-4 py-2.5 bg-[#0D1017]">
                <span className="text-sm font-medium text-[#9AA4B8]">{row.label}</span>
                <div className="flex items-center gap-2.5">
                  <span className={`text-sm font-mono font-semibold tabular-nums ${row.tone}`}>
                    {row.val}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyValue(row.key, row.val)}
                    aria-label={`Copy ${row.label}`}
                    className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[#232A38] bg-[#161B26] text-[#9AA4B8] hover:text-[#F4F1EA] hover:border-[#D4A853] transition-colors cursor-pointer"
                  >
                    {copiedField === row.key ? (
                      <Check className="w-4 h-4 text-[#22C55E]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs text-[#8B95A7] px-1">
            <span>
              Status: <strong className="text-[#F4F1EA]">{signal.status}</strong>
            </span>
            {rrRatio && (
              <span className="font-mono tabular-nums">
                Risk / Reward: <strong className="text-[#D4A853]">{rrRatio}</strong>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => copyValue('all', fullSummary)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#2A3346] bg-[#161B26] text-[#F4F1EA] text-sm font-semibold hover:border-[#D4A853] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              {copiedField === 'all' ? <Check className="w-4 h-4 text-[#22C55E]" /> : <Copy className="w-4 h-4" />}
              {copiedField === 'all' ? 'Copied' : 'Copy Signal Text'}
            </button>

            <button
              type="button"
              disabled={sendingTelegram}
              onClick={() => onSendTelegram(signal)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#D4A853] text-[#090B0F] text-sm font-semibold hover:bg-[#E2BA6B] disabled:opacity-45 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {sendingTelegram ? 'Sending...' : 'Send to Telegram'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
