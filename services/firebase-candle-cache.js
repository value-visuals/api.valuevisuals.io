import { db } from "../config/firebase.js";
import { getCandlesInRange, downsampleCandles } from "./market-utils.js";
import { createMarketSeriesCache } from "./market-cache-core.js";
import { createCandleReader } from "./firebase-candle-reader.js";

export function createFirebaseCandleCache({ symbols, currencies = ["USD"], legacyUsd = false, ttlSeconds, label = "market", incremental = false }) {
  const readData = createCandleReader({ legacyUsd, incremental, firestore: db });
  const configured = Number(ttlSeconds);

  const effectiveTtl = incremental ? (Number.isFinite(configured) && configured >= 5 ? Math.min(configured, 60) : 60) : ttlSeconds;

  return createMarketSeriesCache({ symbols, currencies, ttlSeconds: effectiveTtl, label, fetchCandles: readData, awaitFresh: incremental });
}

export { getCandlesInRange, downsampleCandles };