export type SignalSide = 'BUY' | 'SELL' | string;

export interface TradingSignal {
  id: string;
  side: SignalSide;
  symbol: string;
  entry: string | number;
  sl: string | number;
  tp: string | number;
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

export interface AppSettings {
  feedUrl: string;
  telegramUrl: string;
  websiteUrl: string;
  phoneNumber: string;
  autoRefreshSeconds: number;
}
