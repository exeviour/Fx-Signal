import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MB limit
const FETCH_TIMEOUT_MS = 10_000;

interface RawSignalRecord {
  id?: unknown;
  side?: unknown;
  direction?: unknown;
  type?: unknown;
  symbol?: unknown;
  pair?: unknown;
  asset?: unknown;
  entry?: unknown;
  entryPrice?: unknown;
  sl?: unknown;
  stopLoss?: unknown;
  tp?: unknown;
  takeProfit?: unknown;
  status?: unknown;
  state?: unknown;
  market?: unknown;
  timeframe?: unknown;
  tf?: unknown;
  timestamp?: unknown;
  time?: unknown;
  createdAt?: unknown;
  notes?: unknown;
  comment?: unknown;
}

function isPrivateOrBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (net.isIPv4(lower)) {
    return isPrivateOrBlockedIpv4(lower);
  }
  if (net.isIPv6(lower)) {
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('::ffff:')) {
      const mappedV4 = lower.slice(7);
      if (net.isIPv4(mappedV4)) {
        return isPrivateOrBlockedIpv4(mappedV4);
      }
    }
    // fc00::/7 (unique local fc.. or fd..) and fe80::/10 (link-local)
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true;
    }
    return false;
  }
  return true;
}

async function validateExternalHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid feed URL format. Include https:// or http://.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// feed URLs are allowed.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Feed URLs must not contain embedded credentials.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local or internal hostnames are not permitted.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error('Private or loopback IP addresses are not permitted.');
    }
    return parsed;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Could not resolve feed hostname.');
  }
  for (const record of records) {
    if (isPrivateOrBlockedIp(record.address)) {
      throw new Error('Feed hostname resolved to a restricted network address.');
    }
  }

  return parsed;
}

function normalizeSignals(decoded: unknown): Array<Record<string, unknown>> {
  let rawList: unknown[] = [];

  if (Array.isArray(decoded)) {
    rawList = decoded;
  } else if (decoded && typeof decoded === 'object') {
    const obj = decoded as Record<string, unknown>;
    if (Array.isArray(obj.signals)) {
      rawList = obj.signals;
    } else if (Array.isArray(obj.data)) {
      rawList = obj.data;
    } else if (Array.isArray(obj.items)) {
      rawList = obj.items;
    } else {
      throw new Error('JSON response must be an array or contain a "signals" array.');
    }
  } else {
    throw new Error('Feed endpoint did not return a valid JSON object or array.');
  }

  return rawList
    .filter((entry): entry is RawSignalRecord => Boolean(entry) && typeof entry === 'object')
    .map((item, idx) => {
      const sideRaw = item.side ?? item.direction ?? item.type ?? 'BUY';
      const symbolRaw = item.symbol ?? item.pair ?? item.asset ?? 'UNKNOWN';
      const entryRaw = item.entry ?? item.entryPrice ?? '—';
      const slRaw = item.sl ?? item.stopLoss ?? '—';
      const tpRaw = item.tp ?? item.takeProfit ?? '—';
      const statusRaw = item.status ?? item.state ?? 'OPEN';
      const idRaw = item.id ?? `${String(symbolRaw)}-${idx}-${String(entryRaw)}`;

      return {
        id: String(idRaw),
        side: String(sideRaw).toUpperCase().trim(),
        symbol: String(symbolRaw).trim(),
        entry: typeof entryRaw === 'number' || typeof entryRaw === 'string' ? entryRaw : String(entryRaw),
        sl: typeof slRaw === 'number' || typeof slRaw === 'string' ? slRaw : String(slRaw),
        tp: typeof tpRaw === 'number' || typeof tpRaw === 'string' ? tpRaw : String(tpRaw),
        status: String(statusRaw).toUpperCase().trim(),
        market: item.market ? String(item.market) : undefined,
        timeframe: item.timeframe ? String(item.timeframe) : item.tf ? String(item.tf) : undefined,
        timestamp: item.timestamp
          ? String(item.timestamp)
          : item.time
            ? String(item.time)
            : item.createdAt
              ? String(item.createdAt)
              : undefined,
        notes: item.notes ? String(item.notes) : item.comment ? String(item.comment) : undefined,
      };
    });
}

async function fetchExternalJsonWithValidation(initialUrl: string): Promise<unknown> {
  let currentUrl = await validateExternalHttpUrl(initialUrl);
  let redirects = 0;

  while (redirects <= 2) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(currentUrl.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json, text/plain;q=0.9',
          'User-Agent': 'SignalPulse-FeedClient/1.0',
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || redirects >= 2) {
          throw new Error(`Feed returned redirect HTTP ${response.status} without a valid target.`);
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await validateExternalHttpUrl(nextUrl);
        redirects += 1;
        continue;
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      const contentLengthHeader = response.headers.get('content-length');
      if (contentLengthHeader && Number.parseInt(contentLengthHeader, 10) > MAX_PAYLOAD_BYTES) {
        throw new Error('Feed payload exceeds the 2 MB maximum size.');
      }

      const text = await response.text();
      if (Buffer.byteLength(text, 'utf8') > MAX_PAYLOAD_BYTES) {
        throw new Error('Feed payload exceeds the 2 MB maximum size.');
      }

      return JSON.parse(text) as unknown;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Too many redirects while fetching feed.');
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/sample-feed', (_req, res) => {
    const now = Date.now();
    const sampleSignals = [
      {
        id: 'sp-v75-01',
        side: 'BUY',
        symbol: 'Volatility 75 Index',
        entry: '248910.45',
        sl: '246400.00',
        tp: '254800.00',
        status: 'OPEN',
        market: 'Deriv Synthetics',
        timeframe: 'M15',
        timestamp: new Date(now - 8 * 60_000).toISOString(),
        notes: 'Break & retest above intraday demand zone.',
      },
      {
        id: 'sp-xau-02',
        side: 'SELL',
        symbol: 'XAUUSD',
        entry: '2648.50',
        sl: '2656.20',
        tp: '2632.00',
        status: 'OPEN',
        market: 'MT5 Metals',
        timeframe: 'H1',
        timestamp: new Date(now - 24 * 60_000).toISOString(),
        notes: 'Liquidity sweep at London session high.',
      },
      {
        id: 'sp-boom-03',
        side: 'BUY',
        symbol: 'Boom 1000 Index',
        entry: '12845.10',
        sl: '12810.00',
        tp: '12920.00',
        status: 'TP HIT',
        market: 'Deriv Synthetics',
        timeframe: 'M5',
        timestamp: new Date(now - 75 * 60_000).toISOString(),
        notes: 'Spike continuation captured on M5 structure.',
      },
      {
        id: 'sp-eur-04',
        side: 'BUY',
        symbol: 'EURUSD',
        entry: '1.08420',
        sl: '1.08180',
        tp: '1.08950',
        status: 'OPEN',
        market: 'MT5 Forex',
        timeframe: 'H4',
        timestamp: new Date(now - 110 * 60_000).toISOString(),
        notes: 'Bullish order block alignment with DXY pullback.',
      },
      {
        id: 'sp-crash-05',
        side: 'SELL',
        symbol: 'Crash 500 Index',
        entry: '4192.80',
        sl: '4215.00',
        tp: '4135.00',
        status: 'OPEN',
        market: 'Deriv Synthetics',
        timeframe: 'M15',
        timestamp: new Date(now - 140 * 60_000).toISOString(),
        notes: 'Supply zone rejection near daily resistance.',
      },
      {
        id: 'sp-gbp-06',
        side: 'SELL',
        symbol: 'GBPUSD',
        entry: '1.26740',
        sl: '1.27050',
        tp: '1.26100',
        status: 'CLOSED',
        market: 'MT5 Forex',
        timeframe: 'H1',
        timestamp: new Date(now - 240 * 60_000).toISOString(),
        notes: 'Closed manually ahead of CPI release.',
      },
    ];

    res.json({
      signals: sampleSignals,
      fetchedAt: new Date().toISOString(),
      source: 'sample-mt5-deriv-feed',
    });
  });

  app.get('/api/feed', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Set your JSON Signals URL in Settings first.' });
      return;
    }

    try {
      const decoded = await fetchExternalJsonWithValidation(rawUrl);
      const signals = normalizeSignals(decoded);
      res.json({
        signals,
        fetchedAt: new Date().toISOString(),
        source: rawUrl,
      });
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'AbortError'
          ? 'Request timed out after 10 seconds.'
          : error instanceof Error
            ? error.message
            : 'Unable to fetch signals feed.';
      res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SignalPulse server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SignalPulse server:', err);
  process.exit(1);
});
