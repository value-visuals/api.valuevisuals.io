import rateLimit from "express-rate-limit";

const makeLimiter = (windowMs, limit, message) => rateLimit({
  windowMs, limit,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: message, code: "RATE_LIMITED" }
});

// Independent limits prevent public and authenticated requests from blocking one another.
export const marketLimiter = makeLimiter(60_000, 180, "Too many market data requests");
export const polymarketLimiter = makeLimiter(60_000, 30, "Too many prediction market requests");
export const subscribeLimiter = makeLimiter(60 * 60_000, 10, "Too many subscription attempts");
export const applyLimiter = makeLimiter(60 * 60_000, 5, "Too many application attempts");
export const privateLimiter = makeLimiter(60_000, 120, "Too many authenticated requests");
export const authValidationLimiter = makeLimiter(60_000, 60, "Too many authentication verification attempts");