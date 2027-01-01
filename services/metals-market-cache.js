import {
  createFirebaseCandleCache,
  getCandlesInRange,
  downsampleCandles,
} from "./firebase-candle-cache.js";

const cache = createFirebaseCandleCache({
  symbols: ["XAU", "XAG"],
  legacyUsd: true,
  incremental: true,
  ttlSeconds: process.env.METALS_MARKET_CACHE_TTL_SECONDS,
  label: "metals-market-cache",
});

export const {
  getMarketData,
  refreshMarketData,
  getMarketCacheStatus,
} = cache;

export const preloadMetalsMarketData =
  cache.preloadMarketData;

export {
  getCandlesInRange,
  downsampleCandles,
};