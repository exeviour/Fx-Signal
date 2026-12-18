import React, { useMemo, useState } from 'react';
import {
  RefreshCw,
  Search,
  Settings,
  ArrowUpRight,
  ArrowDownRight,
  Copy,
  Check,
  AlertTriangle,
  Radio,
} from 'lucide-react';
import type { TradingSignal } from '../types/signal';
import { formatRelativeTime } from '../utils/url';

interface SignalsViewProps {
  signals: TradingSignal[];
  loading: boolean;
  error: string | null;
  feedUrl: string;
  isSampleActive: boolean;
  lastFetchedAt: string | null;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onLoadSampleFeed: () => void;
  onSelectSignal: (signal: TradingSignal) => void;
}

type SideFilter = 'ALL' | 'BUY' | 'SELL';
type StatusFilter = 'ALL' | 'OPEN' | 'CLOSED';

export const SignalsView: React.FC<SignalsViewProps> = ({
  signals,
  loading,
  error,
  feedUrl,
  isSampleActive,
  lastFetchedAt,
  onRefresh,
  onOpenSettings,
  onLoadSampleFeed,
  onSelectSignal,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sideFilter, setSideFilter] = useState<SideFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const isConfigured = Boolean(feedUrl.trim()) || isSampleActive;

  const filteredSignals = useMemo(() => {
    return signals.filter((s) => {
      const matchesSearch =
        !searchQuery.trim() ||
        s.symbol.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
        (s.market && s.market.toLowerCase().includes(searchQuery.trim().toLowerCase()));

      const upperSide = s.side.toUpperCase();
      const matchesSide =
        sideFilter === 'ALL' ||
        (sideFilter === 'BUY' && (upperSide.includes('BUY') || upperSide.includes('CALL'))) ||
        (sideFilter === 'SELL' && (upperSide.includes('SELL') || upperSide.includes('PUT')));

      const upperStatus = s.status.toUpperCase();
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'OPEN' && upperStatus.includes('OPEN')) ||
        (statusFilter === 'CLOSED' && !upperStatus.includes('OPEN'));

      return matchesSearch && matchesSide && matchesStatus;
    });
  }, [signals, searchQuery, sideFilter, statusFilter]);

  const stats = useMemo(() => {
    const openCount = signals.filter((s) => s.status.toUpperCase().includes('OPEN')).length;
    const buyCount = signals.filter((s) => {
      const u = s.side.toUpperCase();
      return u.includes('BUY') || u.includes('CALL');
    }).length;
    const sellCount = signals.filter((s) => {
      const u = s.side.toUpperCase();
      return u.includes('SELL') || u.includes('PUT');
    }).length;
    return { total: signals.length, openCount, buyCount, sellCount };
  }, [signals]);

  const handleQuickCopy = async (e: React.MouseEvent, signal: TradingSignal) => {
    e.stopPropagation();
    const summary = `${signal.side} ${signal.symbol} | Entry: ${signal.entry} | SL: ${signal.sl} | TP: ${signal.tp}`;
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedId(signal.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <section aria-label="Live Signals Feed" className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>{isSampleActive ? 'Sample MT5 & Deriv Feed' : 'Custom JSON Relay'}</span>
              <span aria-hidden="true">·</span>
              <span>
                {lastFetchedAt ? `Updated ${formatRelativeTime(lastFetchedAt)}` : 'Not synced yet'}
              </span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
              Live Signals
            </h1>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings className="w-4 h-4 text-slate-500" />
              Feed URL
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading || !isConfigured}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0F3560] text-white text-sm font-semibold hover:bg-[#0B2849] disabled:opacity-50 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        {/* Summary Metrics Strip */}
        {isConfigured && !error && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-200">
            <div>
              <p className="text-xs font-medium text-slate-500">Total Signals</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {stats.total}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Open Setups</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#0F3560] mt-0.5">
                {stats.openCount}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Buy Signals</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#198754] mt-0.5">
                {stats.buyCount}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Sell Signals</p>
              <p className="text-xl font-bold font-mono tabular-nums text-red-600 mt-0.5">
                {stats.sellCount}
              </p>
            </div>
          </div>
        )}

        {/* Filter & Search Bar */}
        {isConfigured && (
          <div className="flex flex-col lg:flex-row lg:items-center gap-3 pt-4 border-t border-slate-200">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by symbol or market (e.g. V75, XAUUSD, EURUSD)"
                aria-label="Filter signals by symbol"
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F3560]/20 focus:border-[#0F3560]"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl" role="group" aria-label="Filter by direction">
                {(['ALL', 'BUY', 'SELL'] as SideFilter[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setSideFilter(opt)}
                    className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      sideFilter === opt
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt === 'ALL' ? 'All Sides' : opt}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl" role="group" aria-label="Filter by status">
                {(['ALL', 'OPEN', 'CLOSED'] as StatusFilter[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setStatusFilter(opt)}
                    className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      statusFilter === opt
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt === 'ALL' ? 'All Status' : opt === 'OPEN' ? 'Open' : 'Closed / Hit'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* State 1: Unconfigured */}
      {!isConfigured && !loading && (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-2xl bg-[#0F3560]/10 text-[#0F3560] flex items-center justify-center mx-auto mb-4">
            <Radio className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            Set your JSON Signals URL in Settings first.
          </h2>
          <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto leading-relaxed">
            Connect your Deriv or MT5 HTTPS relay endpoint to stream live signals, or load the built-in sample feed to test levels and filtering.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-6">
            <button
              type="button"
              onClick={onOpenSettings}
              className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0F3560] text-white text-sm font-semibold hover:bg-[#0B2849] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Configure Feed URL
            </button>
            <button
              type="button"
              onClick={onLoadSampleFeed}
              className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Load Sample MT5 Feed
            </button>
          </div>
        </div>
      )}

      {/* State 2: Loading Skeleton */}
      {loading && signals.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-200 overflow-hidden" aria-busy="true">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="p-4 sm:px-6 flex items-center justify-between gap-4 animate-pulse">
              <div className="space-y-2 flex-1">
                <div className="h-4 bg-slate-200 rounded w-40" />
                <div className="h-3 bg-slate-100 rounded w-64" />
              </div>
              <div className="h-4 bg-slate-200 rounded w-20" />
            </div>
          ))}
        </div>
      )}

      {/* State 3: Error */}
      {error && !loading && (
        <div className="bg-white rounded-2xl border border-red-200 p-6 sm:p-8 text-center max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-3">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Unable to load signals feed</h2>
          <p className="text-sm text-red-700 mt-1.5 break-words">{error}</p>
          <div className="flex items-center justify-center gap-3 mt-5">
            <button
              type="button"
              onClick={onRefresh}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0F3560] text-white text-sm font-semibold hover:bg-[#0B2849] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[44px] px-5 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Edit Feed URL
            </button>
          </div>
        </div>
      )}

      {/* State 4: Populated Table (Desktop) & Cards (Mobile) */}
      {isConfigured && !error && !(loading && signals.length === 0) && (
        <>
          {filteredSignals.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
              <p className="text-sm font-semibold text-slate-900">No signals match your current filter.</p>
              <p className="text-xs text-slate-500 mt-1">
                Try clearing the symbol search or switching back to All Sides.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSideFilter('ALL');
                  setStatusFilter('ALL');
                }}
                className="mt-4 min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <>
              {/* Desktop Data Table */}
              <div className="hidden md:block bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                        <th className="py-3.5 px-5">Symbol</th>
                        <th className="py-3.5 px-4">Side</th>
                        <th className="py-3.5 px-4 text-right">Entry</th>
                        <th className="py-3.5 px-4 text-right">Stop Loss</th>
                        <th className="py-3.5 px-4 text-right">Take Profit</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-5 text-right">Levels</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-sm">
                      {filteredSignals.map((signal) => {
                        const upperSide = signal.side.toUpperCase();
                        const isBuy = upperSide.includes('BUY') || upperSide.includes('CALL');
                        const isOpen = signal.status.toUpperCase().includes('OPEN');
                        const isTpHit = signal.status.toUpperCase().includes('TP');

                        return (
                          <tr
                            key={signal.id}
                            onClick={() => onSelectSignal(signal)}
                            className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                          >
                            <td className="py-3.5 px-5">
                              <div className="font-semibold text-slate-900">{signal.symbol}</div>
                              {(signal.market || signal.timeframe || signal.timestamp) && (
                                <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                                  {signal.market && <span>{signal.market}</span>}
                                  {signal.market && signal.timeframe && <span aria-hidden="true">·</span>}
                                  {signal.timeframe && <span>{signal.timeframe}</span>}
                                  {(signal.market || signal.timeframe) && signal.timestamp && (
                                    <span aria-hidden="true">·</span>
                                  )}
                                  {signal.timestamp && <span>{formatRelativeTime(signal.timestamp)}</span>}
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-flex items-center gap-1 font-semibold ${
                                  isBuy ? 'text-[#198754]' : 'text-red-600'
                                }`}
                              >
                                {isBuy ? (
                                  <ArrowUpRight className="w-4 h-4" />
                                ) : (
                                  <ArrowDownRight className="w-4 h-4" />
                                )}
                                {signal.side}
                              </span>
                            </td>

                            <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                              {signal.entry}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums text-red-600">
                              {signal.sl}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#198754]">
                              {signal.tp}
                            </td>

                            <td className="py-3.5 px-4">
                              <span
                                className={`text-xs font-semibold ${
                                  isOpen
                                    ? 'text-[#0F3560]'
                                    : isTpHit
                                      ? 'text-[#198754]'
                                      : 'text-slate-500'
                                }`}
                              >
                                {signal.status}
                              </span>
                            </td>

                            <td className="py-3.5 px-5 text-right">
                              <button
                                type="button"
                                onClick={(e) => handleQuickCopy(e, signal)}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-white hover:border-slate-300 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {copiedId === signal.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-[#198754]" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                                    Copy
                                  </>
                                )}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Card Feed */}
              <div className="md:hidden space-y-3">
                {filteredSignals.map((signal) => {
                  const upperSide = signal.side.toUpperCase();
                  const isBuy = upperSide.includes('BUY') || upperSide.includes('CALL');
                  const isOpen = signal.status.toUpperCase().includes('OPEN');
                  const isTpHit = signal.status.toUpperCase().includes('TP');

                  return (
                    <div
                      key={signal.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectSignal(signal)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectSignal(signal);
                        }
                      }}
                      className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 active:scale-[0.99] transition-transform cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-0.5 text-xs font-bold ${
                                isBuy ? 'text-[#198754]' : 'text-red-600'
                              }`}
                            >
                              {isBuy ? (
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              ) : (
                                <ArrowDownRight className="w-3.5 h-3.5" />
                              )}
                              {signal.side}
                            </span>
                            <h3 className="text-base font-bold text-slate-900">{signal.symbol}</h3>
                          </div>
                          {(signal.market || signal.timeframe || signal.timestamp) && (
                            <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                              {signal.market && <span>{signal.market}</span>}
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
                          )}
                        </div>

                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            isOpen ? 'text-[#0F3560]' : isTpHit ? 'text-[#198754]' : 'text-slate-500'
                          }`}
                        >
                          {signal.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-100 text-xs">
                        <div>
                          <span className="text-slate-500 block">Entry</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            {signal.entry}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">SL</span>
                          <span className="font-mono tabular-nums font-semibold text-red-600">
                            {signal.sl}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">TP</span>
                          <span className="font-mono tabular-nums font-semibold text-[#198754]">
                            {signal.tp}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
};
