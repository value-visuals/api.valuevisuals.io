function toMillis(value) {
  if (value == null) return null;

  if (typeof value?.toMillis === "function") {
    return value.toMillis();
  }

  if (typeof value === "object" && Number.isFinite(value.seconds)) {
    return (
      Number(value.seconds) * 1000 +
      Math.floor(Number(value.nanoseconds || 0) / 1_000_000)
    );
  }

  const numeric = Number(value);

  return Number.isFinite(numeric)
    ? numeric < 100_000_000_000
      ? numeric * 1000
      : numeric
    : null;
}

function documentTimestamp(id, symbol, currency) {
  const prefix = new RegExp(
    `^${symbol}(?:[_:-]${currency})?[_:-](\\d+(?:\\.\\d+)?)$`,
    "i"
  );

  const match = String(id).match(prefix);

  return match ? toMillis(match[1]) : null;
}

function toCandle(doc, symbol, currency, isMetal) {
  const data = doc.data() || {};

  const t =
    toMillis(data.timestamp) ??
    documentTimestamp(doc.id, symbol, currency);

  const c = Number(
    data.close ?? data.price ?? data.currentPrice
  );

  if (!Number.isFinite(t) || !Number.isFinite(c) || c < 0) {
    return null;
  }

  const priceOr = key =>
    data[key] == null || !Number.isFinite(Number(data[key]))
      ? c
      : Number(data[key]);

  const optional = key =>
    data[key] != null && Number.isFinite(Number(data[key]))
      ? Number(data[key])
      : null;

  return {
    t,
    o: priceOr("open"),
    h: priceOr("high"),
    l: priceOr("low"),
    c,
    volume: optional("volume"),
    ...(!isMetal
      ? { marketCap: optional("marketCap") }
      : {}),
  };
}

const TAIL_OVERLAP_MS = 20 * 60_000;
const FULL_RECONCILE_MS = 6 * 60 * 60_000;

export function mergeCandles(previous, incoming) {
  const byTime = new Map(
    previous.map(candle => [candle.t, candle])
  );

  let changed = false;

  for (const candle of incoming) {
    const old = byTime.get(candle.t);

    if (
      !old ||
      Object.keys(candle).some(
        field => candle[field] !== old[field]
      )
    ) {
      byTime.set(candle.t, candle);
      changed = true;
    }
  }

  return changed
    ? [...byTime.values()].sort((a, b) => a.t - b.t)
    : previous;
}

function timestampKind(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.abs(value) < 100_000_000_000
      ? "seconds"
      : "milliseconds";
  }

  if (typeof value?.toMillis === "function") {
    return "timestamp";
  }

  return null;
}

function queryCutoff(time, kind) {
  if (kind === "seconds") return time / 1000;
  if (kind === "timestamp") return new Date(time);

  return time;
}

export function createCandleReader({
  legacyUsd = false,
  incremental = false,
  firestore,
  now = Date.now,
}) {
  const cursors = new Map();

  async function readData(symbol, currency, previous = []) {
    const key = `${symbol}:${currency}`;

    const collection = code =>
      firestore
        .collection("marketData")
        .doc(symbol)
        .collection("candles")
        .doc(code)
        .collection("data");

    const cursor = cursors.get(key);
    const last = previous.at(-1);

    // Refresh recent observations without rereading the entire history.
    if (
      incremental &&
      last &&
      cursor?.kind &&
      now() - cursor.fullReadAt < FULL_RECONCILE_MS
    ) {
      const snapshot = await collection(cursor.currency)
        .where(
          "timestamp",
          ">=",
          queryCutoff(last.t - TAIL_OVERLAP_MS, cursor.kind)
        )
        .get();

      const tail = snapshot.docs
        .map(doc => toCandle(doc, symbol, currency, legacyUsd))
        .filter(Boolean);

      return tail.length
        ? mergeCandles(previous, tail)
        : previous;
    }

    // Initial history load or scheduled reconciliation.
    let code = currency;
    let snapshot = await collection(code).get();

    if (
      snapshot.empty &&
      currency !== currency.toLowerCase()
    ) {
      code = currency.toLowerCase();
      snapshot = await collection(code).get();
    }

    let latest = null;
    const candles = [];

    for (const doc of snapshot.docs) {
      const candle = toCandle(
        doc,
        symbol,
        currency,
        legacyUsd
      );

      if (!candle) continue;

      candles.push(candle);

      if (!latest || candle.t >= latest.t) {
        latest = {
          t: candle.t,
          kind: timestampKind(doc.data()?.timestamp),
        };
      }
    }

    if (latest) {
      cursors.set(key, {
        currency: code,
        kind: latest.kind,
        fullReadAt: now(),
      });
    }

    return mergeCandles([], candles);
  }

  return readData;
}