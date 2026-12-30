export type SignalSide = 'BUY' | 'SELL' | string;

export type FeedSourceMode = 'none' | 'custom' | 'deriv' | 'sample';

export interface TradingSignal {
  id: string;
  side: SignalSide;
  symbol: string;
  entry: string | number;
  sl: string | number;
  tp: string | number;
  tp1?: string | number;
  tp2?: string | number;
  hitPrice?: string | number;
  hitLevel?: string;
  status: string;
  market?: string;
  timeframe?: string;
  timestamp?: string;
  notes?: string;
}

export interface SignalFeedResponse {
  signals: TradingSignal[];
  fetchedAt: string;
  source: string;
}

export interface ScannerConfig {
  granularity: number;
  atrMult: number;
  riskReward: number;
  autoSendTelegram: boolean;
}

export interface AppSettings {
  feedUrl: string;
  telegramUrl: string;
  websiteUrl: string;
  phoneNumber: string;
  autoRefreshSeconds: number;
  scanner: ScannerConfig;
}

export interface IntegrationsStatus {
  derivConfigured: boolean;
  telegramConfigured: boolean;
}

export interface AutoScannerStatus {
  enabled: boolean;
  intervalSeconds: number;
  granularity: number;
  lastScanAt: string | null;
  alertsSentCount: number;
  tpHitsCount?: number;
  slHitsCount?: number;
  lastDispatchError: string | null;
  telegramConfigured: boolean;
  derivConfigured: boolean;
  serverManaged?: boolean;
}
