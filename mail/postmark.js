import { ServerClient } from "postmark";

// Escape dynamic content before inserting it into HTML emails.
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
})[char]);

const cleanSubject = value =>
  String(value ?? "").replace(/[\r\n]/g, " ").slice(0, 150);

const WEBSITE_URL = "https://valuevisuals.io";
const APP_URL = "https://app.valuevisuals.io";
const BRAND_LINE = "Independent cross-market intelligence";
const TAGLINE = "See the signal. Find the value.";

let _client = null;

function getClient() {
  const token = process.env.POSTMARK_TOKEN;

  if (!token) {
    throw new Error(
      "Missing POSTMARK_TOKEN. Set it in your environment or .env before sending email."
    );
  }

  if (!_client) {
    _client = new ServerClient(token);
  }

  return _client;
}

// Shared Value Visuals transactional email layout.
function renderEmail({
  subject,
  category,
  title,
  description,
  body,
  footerNote = ""
}) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">

  <title>${escapeHtml(subject)}</title>

  <style>
    :root {
      color-scheme: light dark;
      supported-color-schemes: light dark;
    }

    @media only screen and (max-width: 620px) {
      .vv-header,
      .vv-content {
        padding: 24px !important;
      }

      .vv-footer {
        padding: 24px !important;
      }

      .vv-heading {
        font-size: 30px !important;
      }
    }

    @media (prefers-color-scheme: dark) {
      .vv-page {
        background-color: #171b20 !important;
      }

      .vv-shell,
      .vv-content {
        background-color: #22272e !important;
        color: #e5e9ef !important;
      }

      .vv-content a.vv-link {
        color: #a5dcd2 !important;
      }

      .vv-content .vv-accent {
        color: #a5dcd2 !important;
      }

      .vv-rule {
        border-top-color: #454c56 !important;
      }

      .vv-header,
      .vv-footer {
        background-color: #101318 !important;
        color: #ffffff !important;
      }
    }
  </style>
</head>

<body
  class="vv-page"
  style="margin:0;padding:24px 8px;background:#edf0f2;font-family:Arial,Helvetica,sans-serif;color:#17202e;"
>
  <table
    role="presentation"
    width="100%"
    cellspacing="0"
    cellpadding="0"
    border="0"
  >
    <tr>
      <td align="center">

        <!--[if mso]>
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0">
          <tr><td>
        <![endif]-->

        <table
          class="vv-shell"
          role="presentation"
          width="600"
          cellspacing="0"
          cellpadding="0"
          border="0"
          bgcolor="#ffffff"
          style="width:100%;max-width:600px;background:#ffffff;"
        >

          <!-- Header -->
          <tr>
            <td
              class="vv-header"
              bgcolor="#101318"
              style="padding:36px;color:#ffffff;"
            >
              <p style="margin:0 0 30px;font-size:17px;font-weight:bold;letter-spacing:3px;color:#ffffff;">
                VALUE VISUALS
              </p>

              <p style="font-size:11px;letter-spacing:2px;color:#b8c0cc;margin:0 0 14px;">
                ${escapeHtml(category)}
              </p>

              <h1
                class="vv-heading"
                style="font-size:36px;line-height:1.15;margin:0${description ? " 0 16px" : ""};color:#ffffff;"
              >
                ${escapeHtml(title)}
              </h1>

              ${description ? `
                <p style="font-size:16px;line-height:1.6;color:#c9d0da;margin:0;">
                  ${escapeHtml(description)}
                </p>
              ` : ""}
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td
              class="vv-content"
              bgcolor="#ffffff"
              style="padding:36px;font-size:15px;line-height:1.7;background:#ffffff;color:#17202e;"
            >
              ${body}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td
              class="vv-footer"
              bgcolor="#101318"
              align="center"
              style="padding:30px;color:#c9d0da;font-size:12px;line-height:1.7;"
            >
              <p style="font-size:16px;letter-spacing:2px;color:#ffffff;font-weight:bold;margin:0 0 12px;">
                VALUE VISUALS
              </p>

              <p style="margin:0 0 12px;">
                ${BRAND_LINE}
              </p>

              <p style="margin:0 0 12px;">
                <a href="${WEBSITE_URL}" style="color:#ffffff;">
                  Website
                </a>

                &nbsp; | &nbsp;

                <a href="${APP_URL}" style="color:#ffffff;">
                  Application
                </a>
              </p>

              <p style="margin:0 0 12px;">
                &copy; ${new Date().getUTCFullYear()} Value Visuals.
                All rights reserved.
              </p>

              ${footerNote ? `
                <p style="margin:0;color:#c9d0da;">
                  ${escapeHtml(footerNote)}
                </p>
              ` : ""}
            </td>
          </tr>

        </table>

        <!--[if mso]>
          </td></tr>
        </table>
        <![endif]-->

      </td>
    </tr>
  </table>
</body>
</html>`;
}

// Reusable email action button.
function renderButton(label, url) {
  return `
    <table
      role="presentation"
      cellspacing="0"
      cellpadding="0"
      border="0"
      style="margin:24px 0 0;"
    >
      <tr>
        <td
          bgcolor="#101318"
          style="padding:14px 24px;border-radius:4px;"
        >
          <a
            href="${escapeHtml(url)}"
            style="color:#ffffff;text-decoration:none;font-weight:bold;"
          >
            ${escapeHtml(label)} &rarr;
          </a>
        </td>
      </tr>
    </table>
  `;
}

// Reusable text link.
function link(label, url) {
  return `
    <a
      class="vv-link"
      href="${escapeHtml(url)}"
      style="color:#586477;text-decoration:underline;"
    >${escapeHtml(label)}</a>
  `;
}

// Reusable content divider.
function renderRule() {
  return `
    <hr
      class="vv-rule"
      style="border:0;border-top:1px solid #e0e4e9;margin:28px 0;"
    >
  `;
}

// Shared plain-text footer.
function textFooter(note = "") {
  return [
    "Value Visuals",
    BRAND_LINE,
    `Website: ${WEBSITE_URL}`,
    `Application: ${APP_URL}`,
    `© ${new Date().getUTCFullYear()} Value Visuals. All rights reserved.`,
    note,
  ].filter(Boolean).join("\n");
}

// Preserve the existing Postmark delivery configuration.
function sendRenderedEmail({
  to,
  subject,
  category,
  title,
  description,
  body,
  textBody,
  footerNote
}) {
  const client = getClient();

  return client.sendEmail({
    From: process.env.FROM_EMAIL,
    To: to,
    Subject: subject,

    HtmlBody: renderEmail({
      subject,
      category,
      title,
      description,
      body,
      footerNote,
    }),

    TextBody: `${textBody.trim()}\n\n${textFooter(footerNote)}`,

    MessageStream:
      process.env.POSTMARK_MESSAGE_STREAM || "outbound",
  });
}

// ============================================================
// Subscriber welcome email
// ============================================================

export async function sendWelcomeEmail(to = {}) {
  const subject = "Welcome to Value Visuals!";

  const footerNote =
    "You received this email because you subscribed to Value Visuals updates. To unsubscribe, reply with the word Unsubscribe.";

  return sendRenderedEmail({
    to,
    subject,

    category: "SUBSCRIPTION CONFIRMED",

    title: "Welcome to Value Visuals.",

    description:
      "Understand your assets. Explore global markets. See the bigger picture.",

    body: `
      <h2 style="font-size:24px;margin:0 0 16px;line-height:1.3;">
        You're subscribed.
      </h2>

      <p style="margin:0 0 20px;">
        Thank you for subscribing to Value Visuals. We'll keep
        you informed about platform developments, market insights
        and expanded coverage across commodities and asset classes.
      </p>

      <p style="margin:0 0 20px;">
        Explore global markets, compare asset performance and
        monitor your portfolio with independent cross-market
        intelligence.
      </p>

      ${renderButton("Explore Value Visuals", APP_URL)}

      <p style="font-size:12px;margin:10px 0 0;">
        ${link("app.valuevisuals.io", APP_URL)}
      </p>

      ${renderRule()}

      <p style="margin:0 0 16px;">
        ${TAGLINE}
      </p>

      <p style="margin:0;">
        <strong>The Value Visuals Team</strong>
      </p>
    `,

    textBody: `
Welcome to Value Visuals.

You're subscribed.

Thank you for subscribing to Value Visuals. We'll keep you informed about platform developments, market insights and expanded coverage across commodities and asset classes.

Explore global markets, compare asset performance and monitor your portfolio with independent cross-market intelligence.

Explore Value Visuals: ${APP_URL}

${TAGLINE}

The Value Visuals Team
    `,

    footerNote,
  });
}

// ============================================================
// Application account welcome (not a marketing subscription)
// ============================================================

export async function sendAccountWelcomeEmail({ to, displayName }) {
  const greeting = displayName
    ? `Welcome, ${displayName}.`
    : "Welcome to Value Visuals.";

  const description =
    "Your Value Visuals workspace is ready.";

  const message =
    "Explore global markets, track your portfolio, and personalize your research across commodities and asset classes.";

  const footerNote =
    "You received this email because an account was created at app.valuevisuals.io. If you did not create this account, please contact us.";

  return sendRenderedEmail({
    to,

    subject: "Welcome to Value Visuals — your account is ready",

    category: "ACCOUNT CREATED",

    title: greeting,

    description,

    body: `
      <p style="margin:0 0 20px;">
        ${escapeHtml(message)}
      </p>

      ${renderButton("Open your workspace", APP_URL)}

      <p style="font-size:12px;margin:10px 0 0;">
        ${link("app.valuevisuals.io", APP_URL)}
      </p>

      ${renderRule()}

      <p style="margin:0 0 16px;">
        ${TAGLINE}
      </p>

      <p style="margin:0;">
        <strong>The Value Visuals Team</strong>
      </p>
    `,

    textBody: `${greeting}

${description}

${message}

Open your workspace: ${APP_URL}

${TAGLINE}

The Value Visuals Team`,

    footerNote,
  });
}

// ============================================================
// Volunteer application confirmation
// ============================================================

export async function sendVolunteerApplicationReceipt({
  to,
  firstName,
  jobTitle,
  jobId
}) {
  const safeTitle = jobTitle || "the position";
  const safeId = jobId ? ` (${jobId})` : "";

  const subject =
    `We received your application for ${cleanSubject(safeTitle)}${cleanSubject(safeId)}`;

  const greeting = firstName
    ? `Thank you, ${firstName}.`
    : "Thank you.";

  return sendRenderedEmail({
    to,
    subject,

    category: "APPLICATION RECEIVED",

    title: "Thank you for applying.",

    description:
      "Your application has been received by the Value Visuals team.",

    body: `
      <h2 style="font-size:24px;margin:0 0 16px;line-height:1.3;">
        ${escapeHtml(greeting)}
      </h2>

      <p style="margin:0 0 20px;">
        We appreciate your interest in
        <strong>${escapeHtml(safeTitle)}${escapeHtml(safeId)}</strong>
        at Value Visuals.
      </p>

      <p style="margin:0 0 20px;">
        Our team will review your application and reach out
        if there's a fit. In the meantime, you can learn more
        about Value Visuals on our website.
      </p>

      ${renderButton("Visit our website", WEBSITE_URL)}

      <p style="font-size:12px;margin:10px 0 0;">
        ${link("valuevisuals.io", WEBSITE_URL)}
      </p>

      ${renderRule()}

      <p style="margin:0 0 16px;">
        If you have questions, reply to this email.
      </p>

      <p style="margin:0;">
        <strong>The Value Visuals Team</strong>
      </p>
    `,

    textBody: `
${greeting}

We appreciate your interest in ${safeTitle}${safeId} at Value Visuals.

Our team will review your application and reach out if there's a fit. In the meantime, you can learn more about Value Visuals on our website:

${WEBSITE_URL}

If you have questions, reply to this email.

The Value Visuals Team
    `,
  });
}

// ============================================================
// Administrative volunteer application notification
// ============================================================

export async function notifyAdminOfVolunteer({
  applicant,
  jobTitle,
  jobId
}) {
  const safeTitle = jobTitle || "Open Position";
  const safeId = jobId || "N/A";

  const {
    id,
    firstName,
    middleName,
    lastName,
    phone,
    email,
    socials,
    resumeUrl,
    createdAt
  } = applicant;

  const name = [firstName, middleName, lastName]
    .filter(Boolean)
    .join(" ");

  const timestamp = createdAt || "Server Timestamp";

  const subject =
    `New Application: ${cleanSubject(safeTitle)} (${cleanSubject(safeId)})`;

  const socialEntries = Object.entries(socials || {});

  const socialLines = socialEntries
    .map(([key, value]) => `
      <li>
        <strong>${escapeHtml(key)}:</strong>
        ${escapeHtml(value)}
      </li>
    `)
    .join("") || "<li><em>None provided</em></li>";

  // Prevent invalid or unsafe URLs from becoming clickable links.
  let safeResumeUrl = "";

  if (resumeUrl) {
    try {
      const url = new URL(String(resumeUrl));

      if (
        url.protocol === "https:" ||
        url.protocol === "http:"
      ) {
        safeResumeUrl = String(resumeUrl);
      }
    } catch {
      // Continue sending the notification even if the URL is invalid.
    }
  }

  const resumeHtml = safeResumeUrl
    ? link("View resume", safeResumeUrl)
    : resumeUrl
      ? "Invalid resume URL"
      : "Not uploaded";

  const resumeText = safeResumeUrl ||
    (resumeUrl ? "Invalid resume URL" : "Not uploaded");

  return sendRenderedEmail({
    to: "info@valuevisuals.io",
    subject,

    category: "INTERNAL NOTIFICATION",

    title: "New application received.",

    description:
      "A new volunteer application is available for review.",

    body: `
      <p
        class="vv-accent"
        style="font-size:11px;letter-spacing:2px;color:#087f72;font-weight:bold;margin:0 0 12px;"
      >
        APPLICATION
      </p>

      <p style="margin:0 0 12px;">
        <strong>Position:</strong>
        ${escapeHtml(safeTitle)} (${escapeHtml(safeId)})
      </p>

      <p style="margin:0 0 12px;">
        <strong>Applicant ID:</strong>
        ${escapeHtml(id)}
      </p>

      ${renderRule()}

      <h2 style="font-size:24px;margin:0 0 16px;line-height:1.3;">
        Applicant details
      </h2>

      <ul style="padding-left:20px;margin:0 0 24px;">
        <li><strong>Name:</strong> ${escapeHtml(name)}</li>
        <li><strong>Email:</strong> ${escapeHtml(email)}</li>
        <li><strong>Phone:</strong> ${escapeHtml(phone)}</li>
        <li><strong>Resume:</strong> ${resumeHtml}</li>
        <li><strong>Submitted at:</strong> ${escapeHtml(timestamp)}</li>
      </ul>

      <h3 style="font-size:18px;margin:0 0 12px;">
        Social profiles
      </h3>

      <ul style="padding-left:20px;margin:0;">
        ${socialLines}
      </ul>
    `,

    textBody: `
New application received.

Position: ${safeTitle} (${safeId})
Applicant ID: ${id}

Applicant details:
- Name: ${name}
- Email: ${email}
- Phone: ${phone}
- Resume: ${resumeText}
- Submitted at: ${timestamp}

Social profiles:
${socialEntries
  .map(([key, value]) => `- ${key}: ${value}`)
  .join("\n") || "- None provided"}
    `,
  });
}