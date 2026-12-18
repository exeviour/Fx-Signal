import React, { useState } from 'react';
import { X, Copy, Check, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import type { TradingSignal } from '../types/signal';
import { computeRiskReward, formatRelativeTime } from '../utils/url';

interface SignalDetailModalProps {
  signal: TradingSignal | null;
  onClose: () => void;
}

export const SignalDetailModal: React.FC<SignalDetailModalProps> = ({ signal, onClose }) => {
  const [copiedField, setCopiedField] = useState<string | null>(null);

  if (!signal) return null;

  const isBuy = signal.side.toUpperCase().includes('BUY') || signal.side.toUpperCase().includes('CALL');
  const rrRatio = computeRiskReward(signal.entry, signal.sl, signal.tp);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  const fullSummary = `${signal.side} ${signal.symbol} | Entry: ${signal.entry} | SL: ${signal.sl} | TP: ${signal.tp} | Status: ${signal.status}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="signal-detail-title"
    >
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>{signal.market || 'Live Relay'}</span>
              {signal.timeframe && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{signal.timeframe}</span>
                </>
              )}
              {signal.timestamp && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatRelativeTime(signal.timestamp)}</span>
                </>
              )}
            </div>
            <h2 id="signal-detail-title" className="text-lg font-bold text-slate-900 mt-0.5 flex items-center gap-2">
              {signal.symbol}
              <span
                className={`inline-flex items-center gap-1 text-sm font-semibold ${
                  isBuy ? 'text-[#198754]' : 'text-red-600'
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
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
            {[
              { key: 'entry', label: 'Entry Price', val: String(signal.entry), tone: 'text-slate-900' },
              { key: 'sl', label: 'Stop Loss (SL)', val: String(signal.sl), tone: 'text-red-600' },
              { key: 'tp', label: 'Take Profit (TP)', val: String(signal.tp), tone: 'text-[#198754]' },
            ].map((row) => (
              <div key={row.key} className="flex items-center justify-between px-4 py-3 bg-white">
                <span className="text-sm font-medium text-slate-600">{row.label}</span>
                <div className="flex items-center gap-2.5">
                  <span className={`text-sm font-mono font-semibold tabular-nums ${row.tone}`}>
                    {row.val}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyValue(row.key, row.val)}
                    aria-label={`Copy ${row.label}`}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    {copiedField === row.key ? (
                      <Check className="w-4 h-4 text-[#198754]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs text-slate-600 px-1">
            <span>
              Status: <strong className="text-slate-900">{signal.status}</strong>
            </span>
            {rrRatio && (
              <span className="font-mono tabular-nums">
                Risk / Reward: <strong className="text-slate-900">{rrRatio}</strong>
              </span>
            )}
          </div>

          {signal.notes && (
            <p className="text-sm text-slate-600 leading-relaxed bg-[#F3F5F8] p-3.5 rounded-xl border border-slate-200">
              {signal.notes}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => copyValue('all', fullSummary)}
              className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F3560] text-white text-sm font-semibold hover:bg-[#0B2849] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {copiedField === 'all' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedField === 'all' ? 'Signal Copied' : 'Copy Full MT5 Setup'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
