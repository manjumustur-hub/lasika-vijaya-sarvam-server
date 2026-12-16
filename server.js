
import "dotenv/config";
import express from "express";
import admin from "firebase-admin";

// =====================================================
// LASIKA VIJAYA - SARVAM AI BACKEND V1.2
// Kannada Vaccine Reminder Calling
// Text transcript only - No audio storage
// =====================================================

const app = express();
app.use(express.json({ limit: "1mb" }));

const PORT = Number(process.env.PORT || 8080);
const SARVAM_BASE = "https://apps.sarvam.ai/api/scheduling/v1";

const REQUIRED_ENV = [
  "SARVAM_API_KEY",
  "SARVAM_ORG_ID",
  "SARVAM_WORKSPACE_ID",
  "SARVAM_APP_ID",
  "SARVAM_APP_VERSION",
  "SARVAM_CONNECTION_ID",
  "SARVAM_CALLER_ID",
  "PUBLIC_BASE_URL",
  "WEBHOOK_TOKEN",
  "FIREBASE_SERVICE_ACCOUNT_JSON"
];

for (const key of REQUIRED_ENV) {
  if (!process.env[key]?.trim()) {
    throw new Error(`Missing environment variable: ${key}`);
  }
}

const appVersion = Number(process.env.SARVAM_APP_VERSION);

if (!Number.isInteger(appVersion) || appVersion < 1) {
  throw new Error("SARVAM_APP_VERSION must be a positive integer");
}

const orgId = process.env.SARVAM_ORG_ID.trim();
const workspaceId = process.env.SARVAM_WORKSPACE_ID.trim();

const campaignUrl =
  `${SARVAM_BASE}/orgs/${encodeURIComponent(orgId)}` +
  `/workspaces/${encodeURIComponent(workspaceId)}/campaigns`;

const publicBaseUrl =
  process.env.PUBLIC_BASE_URL.replace(/\/+$/, "");

const webhookToken = process.env.WEBHOOK_TOKEN;

// =====================================================
// FIREBASE INITIALIZATION
// =====================================================

let serviceAccount;

try {
  serviceAccount = JSON.parse(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  );
} catch {
  throw new Error(
    "FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON"
  );
}

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

const db = admin.firestore();

// =====================================================
// COMMON FUNCTIONS
// =====================================================

function normalizeIndianPhone(value) {
  let phone = String(value ?? "").replace(/[\s()-]/g, "");

  if (/^\d{10}$/.test(phone)) {
    phone = `+91${phone}`;
  }

  if (/^91\d{10}$/.test(phone)) {
    phone = `+${phone}`;
  }

  if (!/^\+91[6-9]\d{9}$/.test(phone)) {
    throw new Error(
      "Invalid Indian mobile number in a contact"
    );
  }

  return phone;
}

function normalizeIndianCallerId(value) {
  let phone = String(value ?? "").replace(/[\s()-]/g, "");

  if (/^\d{10}$/.test(phone)) {
    phone = `+91${phone}`;
  }

  if (/^91\d{10}$/.test(phone)) {
    phone = `+${phone}`;
  }

  if (!/^\+91\d{10}$/.test(phone)) {
    throw new Error(
      "SARVAM_CALLER_ID must be an Indian +91 E.164 number"
    );
  }

  return phone;
}

function requiredText(value, fieldName) {
  const text = String(value ?? "").trim();

  if (!text) {
    throw new Error(`Missing ${fieldName}`);
  }

  return text;
}

// =====================================================
// CAMPAIGN TIMESTAMP
// =====================================================

function getCampaignTimestamps() {

  // Sarvam minimum: 120 seconds from now.
  // We use 180 seconds for safety.

  const startDate = new Date(
    Date.now() + 180000
  );

  const configuredEnd =
    process.env.CAMPAIGN_END_TIMESTAMP?.trim();

  const endDate = configuredEnd
    ? new Date(configuredEnd)
    : new Date(
        Date.now() + 30 * 24 * 60 * 60 * 1000
      );

  if (Number.isNaN(endDate.getTime())) {
    throw new Error(
      "CAMPAIGN_END_TIMESTAMP must be a valid ISO 8601 date"
    );
  }

  if (endDate.getTime() <= startDate.getTime()) {
    throw new Error(
      "CAMPAIGN_END_TIMESTAMP must be later than campaign start"
    );
  }

  const maxEnd =
    Date.now() + 400 * 24 * 60 * 60 * 1000;

  if (endDate.getTime() > maxEnd) {
    throw new Error(
      "CAMPAIGN_END_TIMESTAMP cannot be more than 400 days ahead"
    );
  }

  return {
    startTimestamp: startDate.toISOString(),
    endTimestamp: endDate.toISOString()
  };
}

// =====================================================
// SARVAM API REQUEST
// =====================================================

async function sarvamRequest(url, payload) {

  const response = await fetch(url, {
    method: "POST",

    headers: {
      "X-API-Key": process.env.SARVAM_API_KEY,
      "Content-Type": "application/json"
    },

    body: JSON.stringify(payload)
  });

  const raw = await response.text();

  let data;

  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = { raw };
  }

  if (!response.ok) {
    const error = new Error(
      `Sarvam API returned HTTP ${response.status}`
    );

    error.status = response.status;
    error.details = data;

    throw error;
  }

  return data;
}

// =====================================================
// HOME PAGE
// =====================================================

app.get("/", (_req, res) => {

  res.status(200).send(`
    <!doctype html>

    <html lang="kn">

    <head>
      <meta charset="utf-8">

      <meta name="viewport"
        content="width=device-width, initial-scale=1">

      <title>LASIKA VIJAYA</title>
    </head>

    <body style="
      font-family:Arial;
      text-align:center;
      padding:36px">

      <h1>ಲಸಿಕಾ ವಿಜಯ</h1>

      <h2>LASIKA VIJAYA</h2>

      <p>Shahena Banu - Kannada AI Calling</p>

      <h3 style="color:green">
        SERVER LIVE
      </h3>

      <p>Sarvam AI Bridge V1.2</p>

      <a href="/health">
        Check Server Health
      </a>

    </body>
    </html>
  `);
});

// =====================================================
// HEALTH CHECK
// =====================================================

app.get("/health", (_req, res) => {

  res.json({
    ok: true,
    service: "LASIKA VIJAYA Sarvam bridge",
    version: "1.2",
    timestamp: new Date().toISOString()
  });

});

// =====================================================
// FIREBASE AUTHENTICATION
// =====================================================

async function requireFirebaseUser(req, res, next) {

  try {

    const authorization =
      req.headers.authorization || "";

    const match =
      authorization.match(/^Bearer\s+(.+)$/i);

    if (!match) {

      return res.status(401).json({
        error: "Firebase ID token missing"
      });

    }

    req.user = await admin.auth().verifyIdToken(
      match[1]
    );

    return next();

  } catch (error) {

    console.error(
      "Firebase authentication error:",
      error.message
    );

    return res.status(401).json({
      error: "Firebase authentication failed"
    });

  }

}

// =====================================================
// START CAMPAIGN
// =====================================================

app.post(
  "/api/campaigns/start",
  requireFirebaseUser,
  async (req, res) => {

    try {

      const mode = String(
        req.body?.mode || ""
      ).toLowerCase();

      if (!["test", "all"].includes(mode)) {

        return res.status(400).json({
          error: 'mode must be "test" or "all"'
        });

      }

      // Test mode requires one exact document ID.

      if (
        mode === "test" &&
        !req.body?.testDocumentId
      ) {

        return res.status(400).json({
          error: "testDocumentId is required in test mode"
        });

      }

      const testDocumentId =
        String(req.body?.testDocumentId || "");

      // Get parent contacts from Firestore.

      const snapshot = await db
        .collection("AI_Call_Contacts")
        .get();

      let contacts = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      // TEST: Only one parent.

      if (mode === "test") {

        contacts = contacts.filter(
          contact => contact.id === testDocumentId
        );

      }

      // Only consented parents can receive calls.

      contacts = contacts.filter(
        contact => contact.callConsent === true
      );

      if (contacts.length === 0) {

        return res.status(400).json({
          error:
            "No eligible contacts. Check document ID and callConsent=true."
        });

      }

      // Maximum cohort size.

      if (contacts.length > 1000) {

        return res.status(400).json({
          error:
            "More than 1000 contacts. Split into smaller cohorts.",
          eligibleContacts: contacts.length,
          maximumPerCohort: 1000
        });

      }

      const variableName =
        process.env.SARVAM_PARENT_NAME_VARIABLE ||
        "parentName";

      // Prepare users.

      const users = contacts.map(contact => {

        const parentName = requiredText(
          contact.parentName,
          `parentName in contact ${contact.id}`
        );

        const phone = normalizeIndianPhone(
          contact.mobileNumber
        );

        return {

          user_phone_number: phone,

          user_identifier: contact.id,

          app_variables: {
            [variableName]: parentName
          }

        };

      });

      // Campaign information.

      const nowTag = new Date()
        .toISOString()
        .replace(/[:.]/g, "-");

      const webhookUrl =
        `${publicBaseUrl}/webhooks/sarvam/` +
        `${encodeURIComponent(webhookToken)}`;

      const {
        startTimestamp,
        endTimestamp
      } = getCampaignTimestamps();

      const callerId = normalizeIndianCallerId(
        process.env.SARVAM_CALLER_ID
      );

      // Sarvam campaign payload.

      const campaignPayload = {

        name:
          `LASIKA_VIJAYA_${mode.toUpperCase()}_${nowTag}`
          .slice(0, 50),

        app_config: {

          app_id: process.env.SARVAM_APP_ID,

          app_version: appVersion,

          app_type: "agent",

          attempts_per_second: 1,

          connection_configs: [

            {
              connection_id:
                process.env.SARVAM_CONNECTION_ID,

              agent_phone_number: callerId
            }

          ],

          retry_config: {

            max_retries: 3,

            retry_interval_minutes: 30,

            retry_on: {

              busy: {
                enabled: true
              },

              no_answer: {
                enabled: true
              },

              short_duration: {
                enabled: true,
                threshold_seconds: 25
              }

            }

          },

          webhook_config: {

            url: webhookUrl,

            metadata: {
              source: "LASIKA_VIJAYA",
              mode
            }

          }

        },

        start_timestamp: startTimestamp,

        end_timestamp: endTimestamp,

        allowed_schedule: {

          timezone: "Asia/Kolkata",

          allowed_start_time: "09:00",

          allowed_end_time: "18:00",

          allowed_days: [
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday"
          ]

        },

        description:
          "Kannada vaccine reminder calls by Shahena Banu"

      };

      console.log("Creating campaign:", {
        mode,
        contactCount: users.length,
        startTimestamp,
        endTimestamp
      });

      // Create Sarvam campaign.

      const campaign = await sarvamRequest(
        campaignUrl,
        campaignPayload
      );

      const campaignId = campaign.campaign_id;

      if (!campaignId) {

        return res.status(502).json({
          error:
            "Sarvam response did not include campaign_id",
          sarvam: campaign
        });

      }

      // Create streaming cohort.

      const cohortUrl =
        `${campaignUrl}/` +
        `${encodeURIComponent(campaignId)}/cohorts/stream`;

      const cohort = await sarvamRequest(
        cohortUrl,
        {

          name:
            `LASIKA_VIJAYA_${mode}_${nowTag}`
            .slice(0, 50),

          users

        }
      );

      // Save campaign information.

      await db
        .collection("AI_Campaign_Requests")
        .doc(campaignId)
        .set({

          campaignId,

          cohortId: cohort.cohort_id || null,

          mode,

          status: campaign.status || "scheduled",

          cohortStatus:
            cohort.status || "processing",

          contactCount: users.length,

          contactDocumentIds:
            contacts.map(contact => contact.id),

          startTimestamp,

          endTimestamp,

          createdAt:
            admin.firestore.FieldValue.serverTimestamp(),

          createdBy: req.user.uid

        });

      return res.status(200).json({

        ok: true,

        message:
          "Campaign created and contacts submitted. Calls follow the configured schedule.",

        campaignId,

        campaignStatus:
          campaign.status || "unknown",

        cohortId:
          cohort.cohort_id || null,

        cohortStatus:
          cohort.status || "processing",

        queuedContacts: users.length,

        startTimestamp,

        endTimestamp

      });

    } catch (error) {

      console.error(
        "Campaign start error:",
        error.details || error.message
      );

      return res.status(
        error.status || 500
      ).json({

        error:
          error.message || "Server error",

        sarvamDetails:
          error.details || undefined

      });

    }

  }
);

// =====================================================
// SARVAM WEBHOOK
// Saves TEXT transcript and call details only.
// Does not save call audio or recording URLs.
// =====================================================

app.post(
  "/webhooks/sarvam/:token",
  async (req, res) => {

    // Verify webhook token.

    if (req.params.token !== webhookToken) {

      return res.status(401).json({
        error: "Invalid webhook token"
      });

    }

    try {

      const event = req.body || {};

      if (
        !event.attempt_id ||
        !event.user_identifier
      ) {

        return res.status(400).json({
          error:
            "Missing attempt_id or user_identifier"
        });

      }

      // Extract transcript text only.

      const transcript =
        Array.isArray(event.interaction_transcript)

          ? event.interaction_transcript.map(turn => ({

              role: String(turn?.role || ""),

              text: String(turn?.en_text || "")

            }))

          : [];

      const attemptId = String(
        event.attempt_id
      );

      const contactId = String(
        event.user_identifier
      );

      // Call history.

      const history = {

        attemptId,

        campaignId:
          event.campaign_id || null,

        cohortId:
          event.cohort_id || null,

        contactId,

        mobileNumber:
          event.user_phone_number || null,

        completionStatus:
          event.completion_status || null,

        connectivityStatus:
          event.connectivity_status || null,

        failureReason:
          event.failure_reason || null,

        retryAttempt:
          Number(event.retry_attempt || 0),

        durationSeconds:
          event.duration ?? null,

        executedAt:
          event.executed_at || null,

        transcript,

        transcriptText: transcript
          .map(turn =>
            `${turn.role}: ${turn.text}`
          )
          .join("\n"),

        savedAt:
          admin.firestore.FieldValue.serverTimestamp()

      };

      // Save call history.

      await db
        .collection("AI_Call_History")
        .doc(attemptId)
        .set(
          history,
          { merge: true }
        );

      // Update parent contact.

      await db
        .collection("AI_Call_Contacts")
        .doc(contactId)
        .set(

          {

            lastCallStatus:
              event.connectivity_status ||
              event.completion_status ||
              "unknown",

            lastCallAt:
              event.executed_at || null,

            lastAttemptId:
              attemptId,

            lastCallFailureReason:
              event.failure_reason || null

          },

          { merge: true }

        );

      return res.json({
        received: true
      });

    } catch (error) {

      console.error(
        "Webhook save error:",
        error.message
      );

      return res.status(500).json({
        error: "Could not save call result"
      });

    }

  }
);

// =====================================================
// SERVER START
// =====================================================

app.listen(PORT, () => {

  console.log(
    `LASIKA VIJAYA server listening on port ${PORT}`
  );

  console.log(
    "Sarvam AI Backend V1.2 ready"
  );

});
