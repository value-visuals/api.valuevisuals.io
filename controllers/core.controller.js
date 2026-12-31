import fetch from "node-fetch";
import mime from "mime";
import { FieldValue } from "firebase-admin/firestore";
import { auth, db, bucket } from "../config/firebase.js";

import {
  sendWelcomeEmail,
  sendAccountWelcomeEmail,
  sendVolunteerApplicationReceipt,
  notifyAdminOfVolunteer,
} from "../mail/postmark.js";

import {
  normalizeInterests,
  isRecentAccount,
  needsProfileRepair,
  ensureUserProfile,
  deliverAccountWelcome,
} from "../services/user-profile.service.js";

const FIREBASE_WEB_API_KEY = process.env.FIREBASE_WEB_API_KEY;
const MIN_PASSWORD_LEN = Number(process.env.MIN_PASSWORD_LEN || 8);

const timestamp = () => FieldValue.serverTimestamp();

// Health

export async function health(_req, res) {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
  });
}

// Auth

export async function signup(req, res, next) {
  try {
    const { email, password, displayName, interests } = req.body || {};

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: "Valid email required" });
    }

    if (
      typeof password !== "string" ||
      password.length < MIN_PASSWORD_LEN ||
      password.length > 4096
    ) {
      return res.status(400).json({
        error: `Password must be at least ${MIN_PASSWORD_LEN} characters`,
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedInterests = normalizeInterests(interests);

    const userRecord = await auth.createUser({
      email: normalizedEmail,
      password,
      displayName:
        typeof displayName === "string"
          ? displayName.trim().slice(0, 100)
          : undefined,
      emailVerified: false,
      disabled: false,
    });

    await db.collection("users").doc(userRecord.uid).set(
      {
        email: userRecord.email,
        displayName: userRecord.displayName || null,
        createdAt: FieldValue.serverTimestamp(),
        role: "user",
        interests: normalizedInterests,
      },
      { merge: true }
    );

    const customToken = await auth.createCustomToken(userRecord.uid);

    return res.status(201).json({
      uid: userRecord.uid,
      customToken,
      info: "Exchange customToken for an ID token using Firebase client SDK.",
    });
  } catch (err) {
    if (err?.code === "auth/email-already-exists") {
      return res.status(409).json({ error: "Email already in use" });
    }

    next(err);
  }
}

export async function signin(req, res, next) {
  try {
    const { email, password } = req.body || {};

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: "Valid email required" });
    }

    if (
      typeof password !== "string" ||
      !password ||
      password.length > 4096
    ) {
      return res.status(400).json({ error: "Password required" });
    }

    if (!FIREBASE_WEB_API_KEY) {
      return res.status(500).json({
        error: "Server missing FIREBASE_WEB_API_KEY config",
      });
    }

    const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_WEB_API_KEY}`;

    const response = await fetch(url, {
      signal: AbortSignal.timeout(10000),
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: String(email).toLowerCase(),
        password,
        returnSecureToken: true,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      const firebaseError =
        data?.error?.message || "Authentication failed";

      if (firebaseError === "USER_DISABLED") {
        return res.status(403).json({
          error: "Account disabled",
          code: "USER_DISABLED",
        });
      }

      return res.status(401).json({
        error: "Invalid email or password",
        code: "INVALID_CREDENTIALS",
      });
    }

    return res.json({
      uid: data.localId,
      idToken: data.idToken,
      refreshToken: data.refreshToken,
      expiresIn: Number(data.expiresIn || 3600),
    });
  } catch (err) {
    next(err);
  }
}

export async function signout(req, res, next) {
  try {
    const [, token] = (req.headers.authorization || "").split(" ");

    if (!token) {
      return res.status(400).json({
        error: "Missing bearer token",
        code: "AUTH_REQUIRED",
      });
    }

    const decoded = await auth.verifyIdToken(token, true);

    await auth.revokeRefreshTokens(decoded.uid);

    await db.collection("users").doc(decoded.uid).set(
      {
        lastSignoutAt: FieldValue.serverTimestamp(),
      },
      {
        merge: true,
      }
    );

    console.log(
      `[AUTH] Firebase refresh tokens revoked for ${decoded.uid}`
    );

    return res.json({
      ok: true,
      revoked: true,
      message: "Successfully signed out",
    });
  } catch (err) {
    console.error(
      "[AUTH] Signout error:",
      err?.code,
      err?.message
    );

    if (
      err?.code === "auth/id-token-expired" ||
      err?.code === "auth/id-token-revoked"
    ) {
      return res.json({
        ok: true,
        revoked: false,
        alreadyInvalid: true,
      });
    }

    next(err);
  }
}

// Initialize the Firestore profile after Firebase signup.

export async function initializeProfile(req, res, next) {
  try {
    const uid = req.user?.uid;

    if (!uid) {
      return res.status(401).json({ error: "Unauthenticated" });
    }

    if (!Array.isArray(req.body?.interests)) {
      return res.status(400).json({
        error: "interests must be an array",
      });
    }

    const user = await auth.getUser(uid);

    const { profile, sendWelcome } = await ensureUserProfile({
      db,
      user,
      timestamp,
      interests: req.body.interests,
      signup: req.user.firebase?.sign_in_provider === "password",
    });

    if (sendWelcome) {
      void deliverAccountWelcome({
        db,
        user,
        send: sendAccountWelcomeEmail,
        timestamp,
      }).catch((error) =>
        console.error(
          "Account welcome delivery error:",
          error?.code || error?.name
        )
      );
    }

    return res.json({
      uid,
      interests: profile.interests,
    });
  } catch (err) {
    next(err);
  }
}

export async function me(req, res, next) {
  try {
    const uid = req.user?.uid;

    if (!uid) {
      return res.status(401).json({ error: "Unauthenticated" });
    }

    const userDoc = await db.collection("users").doc(uid).get();

    let profile = userDoc.data() || {};

    if (needsProfileRepair(profile)) {
      try {
        const user = await auth.getUser(uid);

        // Avoid racing a new signup's selected interests.
        // Repair older profiles without sending a welcome email.
        if (!isRecentAccount(user)) {
          ({ profile } = await ensureUserProfile({
            db,
            user,
            timestamp,
          }));
        }
      } catch (error) {
        console.error(
          "Account profile repair failed:",
          uid,
          error?.code || error?.name
        );
      }
    }

    return res.json({
      uid,
      email: profile.email || req.user.email || null,
      displayName: profile.displayName || req.user.name || null,
      interests: Array.isArray(profile.interests)
        ? profile.interests
        : [],
      role: profile.role || "user",
      auth_time: req.user.auth_time,
      claims: req.user,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateInterests(req, res, next) {
  try {
    const uid = req.user?.uid;

    if (!uid) {
      return res.status(401).json({ error: "Unauthenticated" });
    }

    if (!Array.isArray(req.body?.interests)) {
      return res.status(400).json({
        error: "interests must be an array",
      });
    }

    const interests = normalizeInterests(req.body.interests);

    const user = await auth.getUser(uid);

    await ensureUserProfile({
      db,
      user,
      timestamp,
      interests,
      update: true,
    });

    return res.json({ interests });
  } catch (err) {
    next(err);
  }
}

export async function mirrorAuthedEmail(req, res, next) {
  try {
    const uid = req.user?.uid;
    const email = req.user?.email;

    if (!uid) {
      return res.status(401).json({ error: "Unauthenticated" });
    }

    if (!email) {
      return res.status(400).json({ error: "No email on session" });
    }

    await db.collection("users").doc(uid).set(
      {
        email: String(email).toLowerCase(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return res.json({ ok: true, email });
  } catch (err) {
    next(err);
  }
}

// Subscribers

function isValidEmail(email) {
  return (
    typeof email === "string" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

export async function subscribe(req, res, next) {
  try {
    const { email, interests } = req.body || {};

    if (!email || typeof email !== "string") {
      return res.status(400).json({ error: "Email is required" });
    }

    const normalized = email.trim().toLowerCase();

    if (
      !isValidEmail(normalized) ||
      normalized.length > 254 ||
      normalized.includes("/")
    ) {
      return res.status(400).json({ error: "Valid email required" });
    }

    // Validate subscription interests when provided.
    if (interests !== undefined) {
      if (
        !Array.isArray(interests) ||
        interests.length < 1 ||
        interests.length > 20 ||
        !interests.every(
          (interest) =>
            typeof interest === "string" &&
            /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(interest)
        ) ||
        new Set(interests).size !== interests.length
      ) {
        return res.status(400).json({
          error: "Invalid subscription interests",
        });
      }
    }

    const subscriberRef = db.collection("subscribers").doc(normalized);

    const shouldSendWelcome = await db.runTransaction(
      async (transaction) => {
        const existing = await transaction.get(subscriberRef);

        const subscriberData = {
          email: normalized,
          subscribed: true,
          updatedAt: FieldValue.serverTimestamp(),
        };

        if (!existing.exists) {
          subscriberData.createdAt = FieldValue.serverTimestamp();
        }

        if (interests !== undefined) {
          subscriberData.interests = interests;
        }

        if (existing.exists) {
          transaction.update(subscriberRef, subscriberData);
        } else {
          transaction.set(subscriberRef, subscriberData);
        }

        return !existing.exists || existing.data()?.subscribed !== true;
      }
    );

    if (shouldSendWelcome) {
      void Promise.resolve()
        .then(() => sendWelcomeEmail(normalized))
        .catch((err) =>
          console.error("Welcome email failed:", err?.message || err)
        );
    }

    return res.json({ message: `Saved: ${normalized}` });
  } catch (err) {
    next(err);
  }
}

export async function subscriberCount(req, res, next) {
  try {
    const snapshot = await db.collection("subscribers").count().get();

    return res.json({
      totalSubscribers: snapshot.data().count,
    });
  } catch (err) {
    next(err);
  }
}

// Careers

export async function getCareers(req, res, next) {
  try {
    const snapshot = await db.collection("careers").get();

    const careers = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return res.json({ careers });
  } catch (err) {
    next(err);
  }
}

export async function getCareer(req, res, next) {
  try {
    const doc = await db.collection("careers").doc(req.params.id).get();

    if (!doc.exists) {
      return res.status(404).json({ error: "Career not found" });
    }

    return res.json({
      career: {
        id: doc.id,
        ...doc.data(),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function addCareers(req, res, next) {
  try {
    const careers = Array.isArray(req.body) ? req.body : [req.body];

    if (
      careers.length === 0 ||
      careers.length > 25 ||
      careers.some(
        (job) => !job || typeof job !== "object" || Array.isArray(job)
      )
    ) {
      return res.status(400).json({
        error: "Provide between 1 and 25 valid job postings",
      });
    }

    const batch = db.batch();
    const careersRef = db.collection("careers");

    careers.forEach((job) => {
      const docRef = careersRef.doc();

      batch.set(docRef, {
        ...job,
        postedAt: job.postedAt || FieldValue.serverTimestamp(),
        active: job.active !== undefined ? job.active : true,
      });
    });

    await batch.commit();

    return res.json({
      message: `${careers.length} job(s) added successfully.`,
    });
  } catch (err) {
    next(err);
  }
}

async function resolveJobTitle(jobId, suppliedTitle) {
  const jobTitle = suppliedTitle ? String(suppliedTitle).trim() : null;

  if (jobTitle || !jobId) return jobTitle;

  const jobDoc = await db.collection("careers").doc(String(jobId)).get();

  if (!jobDoc.exists) return null;

  const data = jobDoc.data() || {};

  return data.title || data.name || data.jobTitle || null;
}

// Volunteers

export async function listVolunteers(req, res, next) {
  try {
    const snapshot = await db
      .collection("volunteers")
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();

    const volunteers = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return res.json({ volunteers });
  } catch (err) {
    next(err);
  }
}

export async function applyVolunteer(req, res, next) {
  try {
    const {
      firstName,
      middleName,
      lastName,
      phone,
      email,
      socials,
      jobId,
      jobTitle: jtRaw,
    } = req.body || {};

    if (
      ![firstName, lastName, phone, email].every(
        (value) => typeof value === "string" && value.trim()
      ) ||
      !isValidEmail(email.trim()) ||
      email.length > 254 ||
      email.includes("/") ||
      firstName.length > 100 ||
      lastName.length > 100 ||
      phone.length > 40
    ) {
      return res.status(400).json({
        error: "Valid firstName, lastName, phone, and email are required.",
      });
    }

    let socialsParsed = [];

    if (typeof socials === "string" && socials.trim()) {
      try {
        socialsParsed = JSON.parse(socials);
      } catch {
        socialsParsed = socials
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
    } else if (Array.isArray(socials)) {
      socialsParsed = socials;
    }

    const socialsNormalized = Object.create(null);

    if (Array.isArray(socialsParsed)) {
      socialsParsed.forEach((entry) => {
        if (typeof entry !== "string") return;

        const [platform, handle] = entry
          .split(/[:=]/)
          .map((s) => s.trim());

        if (
          /^[a-z0-9_-]{1,32}$/i.test(platform) &&
          handle.length <= 200
        ) {
          socialsNormalized[platform.toLowerCase()] = handle;
        }
      });
    } else if (socialsParsed && typeof socialsParsed === "object") {
      Object.entries(socialsParsed).forEach(([platform, handle]) => {
        if (
          /^[a-z0-9_-]{1,32}$/i.test(platform) &&
          typeof handle === "string" &&
          handle.length <= 200
        ) {
          socialsNormalized[platform.toLowerCase()] = handle.trim();
        }
      });
    }

    const jobTitle = await resolveJobTitle(jobId, jtRaw);
    const docRef = db.collection("volunteers").doc();
    const createdAt = FieldValue.serverTimestamp();

    let resumeUrl = null;

    if (req.file) {
      if (!bucket) {
        return res.status(503).json({
          error: "Resume uploads are not configured",
          code: "STORAGE_UNAVAILABLE",
        });
      }

      const ext = mime.getExtension(req.file.mimetype) || "bin";
      const fileName = `volunteers/${docRef.id}/resume.${ext}`;
      const file = bucket.file(fileName);

      await file.save(req.file.buffer, {
        contentType: req.file.mimetype,
        resumable: false,
        metadata: {
          cacheControl: "private, max-age=0, no-transform",
          contentDisposition: "attachment",
        },
      });

      const [signedUrl] = await file.getSignedUrl({
        action: "read",
        expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
      });

      resumeUrl = signedUrl;
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    await docRef.set({
      firstName: String(firstName).trim(),
      middleName: middleName ? String(middleName).trim() : null,
      lastName: String(lastName).trim(),
      phone: String(phone).trim(),
      email: normalizedEmail,
      socials: socialsNormalized,
      resumeUrl,
      resumeUploaded: Boolean(req.file),
      createdAt,
      status: "new",
      jobId: jobId ? String(jobId).trim() : null,
      jobTitle: jobTitle || null,
    });

    const applicantPayload = {
      id: docRef.id,
      firstName,
      middleName,
      lastName,
      phone,
      email: normalizedEmail,
      socials: socialsNormalized,
      resumeUrl,
      createdAt: new Date().toISOString(),
    };

    void Promise.allSettled([
      sendVolunteerApplicationReceipt({
        to: normalizedEmail,
        firstName,
        jobTitle,
        jobId: jobId ? String(jobId) : undefined,
      }),
      notifyAdminOfVolunteer({
        applicant: applicantPayload,
        jobTitle,
        jobId: jobId ? String(jobId) : undefined,
      }),
    ]).then((results) => {
      const failed = results.filter(
        (result) => result.status === "rejected"
      );

      if (failed.length) {
        console.error(
          "Volunteer email notification failure:",
          failed.map((result) => result.reason)
        );
      }
    });

    return res.json({
      message: "Application received",
      id: docRef.id,
      resumeUploaded: Boolean(req.file),
      job: {
        id: jobId || null,
        title: jobTitle || null,
      },
    });
  } catch (err) {
    next(err);
  }
}