// Keep the same interest schema for signup and Settings.
const ALLOWED_INTERESTS = new Set([
  "bitcoin",
  "ethereum",
  "monero",
  "gold",
  "silver",
]);

const SIGNUP_WINDOW_MS = 15 * 60_000;

export function normalizeInterests(interests) {
  if (!Array.isArray(interests)) return [];

  return [
    ...new Set(
      interests
        .filter((value) => typeof value === "string")
        .map((value) => value.trim().toLowerCase())
        .filter((value) => ALLOWED_INTERESTS.has(value))
    ),
  ];
}

export function isRecentAccount(user, now = Date.now()) {
  const created = Date.parse(user.metadata?.creationTime);

  return (
    Number.isFinite(created) &&
    created <= now &&
    now - created <= SIGNUP_WINDOW_MS
  );
}

export function needsProfileRepair(profile) {
  return (
    !profile.email ||
    !Object.hasOwn(profile, "displayName") ||
    !profile.createdAt ||
    !profile.role ||
    !Array.isArray(profile.interests)
  );
}

// Backfill missing fields only. Never reset roles, timestamps,
// existing interests or other profile data.
export async function ensureUserProfile({
  db,
  user,
  timestamp,
  interests = [],
  signup = false,
  update = false,
}) {
  const ref = db.collection("users").doc(user.uid);

  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const profile = snapshot.data() || {};
    const patch = {};

    if (!profile.email) {
      patch.email = user.email || null;
    }

    if (
      !Object.hasOwn(profile, "displayName") ||
      (!profile.displayName && user.displayName)
    ) {
      patch.displayName = user.displayName || null;
    }

    if (!profile.createdAt) {
      const created = Date.parse(user.metadata?.creationTime);

      patch.createdAt = Number.isFinite(created)
        ? new Date(created)
        : timestamp();
    }

    if (!profile.role) {
      patch.role = "user";
    }

    if (update || !Array.isArray(profile.interests)) {
      patch.interests = normalizeInterests(interests);
    }

    if (update) {
      patch.updatedAt = timestamp();
    }

    // Claim delivery atomically before contacting Postmark.
    const sendWelcome =
      signup &&
      isRecentAccount(user) &&
      Boolean(user.email) &&
      !profile.accountWelcomeEmailStatus;

    if (sendWelcome) {
      patch.accountWelcomeEmailStatus = "sending";
      patch.accountWelcomeEmailAttemptedAt = timestamp();
    }

    if (Object.keys(patch).length) {
      transaction.set(ref, patch, { merge: true });
    }

    return {
      profile: { ...profile, ...patch },
      sendWelcome,
    };
  });
}

// Email failure must never roll back an already-created account.
export async function deliverAccountWelcome({
  db,
  user,
  send,
  timestamp,
  log = console,
}) {
  const ref = db.collection("users").doc(user.uid);

  let status = "sent";

  try {
    await send({
      to: user.email,
      displayName: user.displayName,
    });
  } catch (error) {
    status = "failed";

    log.error(
      "Account welcome email failed:",
      user.uid,
      error?.code || error?.name || "unknown"
    );
  }

  try {
    await ref.update({
      accountWelcomeEmailStatus: status,
      accountWelcomeEmailFinishedAt: timestamp(),
    });
  } catch (error) {
    log.error(
      "Account welcome status update failed:",
      user.uid,
      error?.code || error?.name || "unknown"
    );
  }
}