import "dotenv/config";
import express from "express";
import admin from "firebase-admin";

const required = [
  "SARVAM_API_KEY", "SARVAM_ORG_ID", "SARVAM_WORKSPACE_ID",
  "SARVAM_APP_ID", "SARVAM_APP_VERSION", "SARVAM_CONNECTION_ID",
  "SARVAM_CALLER_ID", "PUBLIC_BASE_URL", "WEBHOOK_TOKEN",
  "CAMPAIGN_START_TIMESTAMP", "CAMPAIGN_END_TIMESTAMP",
  "FIREBASE_SERVICE_ACCOUNT_JSON"
];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing environment variable: ${key}`);
}

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
const db = admin.firestore();

const app = express();
app.use(express.json({ limit: "1mb" }));

app.get("/", (_req, res) => {
  res.status(200).send(`
    <!DOCTYPE html>
    <html lang="kn">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>LASIKA VIJAYA</title>
    </head>
    <body style="font-family:Arial;text-align:center;padding:40px">
      <h1>ಲಸಿಕಾ ವಿಜಯ</h1>
      <h2>LASIKA VIJAYA</h2>
      <p>Shahena Banu - Kannada AI Calling</p>
      <h3 style="color:green">SERVER LIVE</h3>
      <p>Firebase and Sarvam Bridge</p>
      <a href="/health">Check Server Health</a>
    </body>
    </html>
  `);
});

const PORT = Number(process.env.PORT || 8080);
const SARVAM_BASE = "https://apps.sarvam.ai/api/scheduling/v1";
const orgId = process.env.SARVAM_ORG_ID;
const workspaceId = process.env.SARVAM_WORKSPACE_ID;
const campaignUrl = `${SARVAM_BASE}/orgs/${orgId}/workspaces/${workspaceId}/campaigns`;

function normalizeIndianPhone(value) {
  let p = String(value ?? "").replace(/[\s()-]/g, "");
  if (/^\d{10}$/.test(p)) p = `+91${p}`;
  if (/^91\d{10}$/.test(p)) p = `+${p}`;
  if (!/^\+91\d{10}$/.test(p)) {
    throw new Error(`Invalid Indian mobile number format for a contact`);
  }
  return p;
}

async function requireFirebaseUser(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const match = header.match(/^Bearer (.+)$/i);
    if (!match) return res.status(401).json({ error: "Firebase ID token missing" });
    req.user = await admin.auth().verifyIdToken(match[1]);
    next();
  } catch {
    return res.status(401).json({ error: "Firebase authentication failed" });
  }
}

async function sarvamPost(url, payload) {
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
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { raw }; }
  if (!response.ok) {
    const error = new Error(`Sarvam API returned HTTP ${response.status}`);
    error.details = data;
    throw error;
  }
  return data;
}

app.get("/health", (_req, res) => res.json({ ok: true, service: "LASIKA VIJAYA Sarvam bridge" }));

/*
  Android calls this endpoint only after the operator presses the call button.
  mode="test" calls one selected document only.
  mode="all" queues every consented document in AI_Call_Contacts.
*/
app.post("/api/campaigns/start", requireFirebaseUser, async (req, res) => {
  try {
    const mode = req.body?.mode;
    const testDocumentId = String(req.body?.testDocumentId || "parent004");

    if (!["test", "all"].includes(mode)) {
      return res.status(400).json({ error: 'mode must be "test" or "all"' });
    }

    const contactsSnapshot = await db.collection("AI_Call_Contacts").get();
    let contacts = contactsSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    if (mode === "test") {
      contacts = contacts.filter(c => c.id === testDocumentId);
    }

    // Do not place automated calls unless consent was explicitly recorded.
    contacts = contacts.filter(c => c.callConsent === true);

    if (contacts.length === 0) {
      return res.status(400).json({
        error: "No eligible contacts. Add callConsent=true to the intended Firestore contact after obtaining permission."
      });
    }

    const users = contacts.map(contact => {
      const parentName = String(contact.parentName || "").trim();
      if (!parentName) throw new Error(`Missing parentName in ${contact.id}`);
      const phone = normalizeIndianPhone(contact.mobileNumber);
      const variableName = process.env.SARVAM_PARENT_NAME_VARIABLE || "parentName";

      return {
        user_phone_number: phone,
        user_identifier: contact.id,
        app_variables: { [variableName]: parentName }
      };
    });

    const nowTag = new Date().toISOString().replace(/[:.]/g, "-");
    const webhookUrl = `${process.env.PUBLIC_BASE_URL.replace(/\/$/, "")}/webhooks/sarvam/${process.env.WEBHOOK_TOKEN}`;

    const campaignPayload = {
      name: `LASIKA_VIJAYA_${mode.toUpperCase()}_${nowTag}`.slice(0, 80),
      app_config: {
        app_id: process.env.SARVAM_APP_ID,
        app_version: Number(process.env.SARVAM_APP_VERSION),
        app_type: "agent",
        attempts_per_second: 1,
        connection_configs: [{
          connection_id: process.env.SARVAM_CONNECTION_ID,
          phone_numbers: [process.env.SARVAM_CALLER_ID],
          weight: 1
        }],
        retry_config: {
          max_retries: 3,
          retry_interval_minutes: 30,
          retry_on: {
            busy: { enabled: true },
            no_answer: { enabled: true },
            short_duration: { enabled: true, threshold_seconds: 25 }
          }
        },
        webhook_config: {
          url: webhookUrl,
          metadata: { source: "LASIKA_VIJAYA", mode }
        }
      },
      start_timestamp: process.env.CAMPAIGN_START_TIMESTAMP,
      end_timestamp: process.env.CAMPAIGN_END_TIMESTAMP,
      allowed_schedule: {
        timezone: "Asia/Kolkata",
        allowed_start_time: "09:00",
        allowed_end_time: "18:00",
        allowed_days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]
      },
      description: "Kannada vaccine reminder calls by Shahena Banu"
    };

    const campaign = await sarvamPost(campaignUrl, campaignPayload);
    const campaignId = campaign.campaign_id;
    if (!campaignId) {
      return res.status(502).json({ error: "Sarvam created no campaign_id", sarvam: campaign });
    }

    const cohortUrl = `${campaignUrl}/${campaignId}/cohorts/stream`;
    const cohort = await sarvamPost(cohortUrl, {
      name: `LASIKA_VIJAYA_${mode}_${nowTag}`.slice(0, 50),
      users
    });

    await db.collection("AI_Campaign_Requests").doc(campaignId).set({
      campaignId,
      cohortId: cohort.cohort_id || null,
      mode,
      status: campaign.status || "scheduled",
      contactCount: users.length,
      contactDocumentIds: contacts.map(c => c.id),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      createdBy: req.user.uid
    });

    return res.json({
      ok: true,
      message: "Campaign created and contacts queued. Calls run only inside the configured schedule.",
      campaignId,
      campaignStatus: campaign.status,
      cohortId: cohort.cohort_id,
      cohortStatus: cohort.status,
      queuedContacts: users.length
    });
  } catch (error) {
    console.error("Campaign start error:", error.details || error.message);
    return res.status(500).json({
      error: error.message || "Server error",
      sarvamDetails: error.details || undefined
    });
  }
});

/*
  Sarvam sends one event per call attempt. This endpoint saves TEXT metadata
  and transcript only. It deliberately does not download or store audio.
  Inline URL webhooks are not signed by Sarvam; the secret URL path is checked.
*/
app.post("/webhooks/sarvam/:token", async (req, res) => {
  if (req.params.token !== process.env.WEBHOOK_TOKEN) {
    return res.status(401).json({ error: "Invalid webhook token" });
  }

  try {
    const event = req.body || {};
    if (!event.attempt_id || !event.user_identifier) {
      return res.status(400).json({ error: "Missing attempt_id or user_identifier" });
    }

    const transcript = Array.isArray(event.interaction_transcript)
      ? event.interaction_transcript.map(turn => ({
          role: String(turn.role || ""),
          text: String(turn.en_text || "")
        }))
      : [];

    const history = {
      attemptId: String(event.attempt_id),
      campaignId: event.campaign_id || null,
      cohortId: event.cohort_id || null,
      contactId: String(event.user_identifier),
      mobileNumber: event.user_phone_number || null,
      completionStatus: event.completion_status || null,
      connectivityStatus: event.connectivity_status || null,
      failureReason: event.failure_reason || null,
      retryAttempt: Number(event.retry_attempt || 0),
      durationSeconds: event.duration ?? null,
      executedAt: event.executed_at || null,
      transcript,
      transcriptText: transcript.map(t => `${t.role}: ${t.text}`).join("\n"),
      savedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    await db.collection("AI_Call_History").doc(String(event.attempt_id)).set(history, { merge: true });

    await db.collection("AI_Call_Contacts").doc(String(event.user_identifier)).set({
      lastCallStatus: event.connectivity_status || event.completion_status || "unknown",
      lastCallAt: event.executed_at || null,
      lastAttemptId: String(event.attempt_id),
      lastCallFailureReason: event.failure_reason || null
    }, { merge: true });

    return res.json({ received: true });
  } catch (error) {
    console.error("Webhook save error:", error.message);
    return res.status(500).json({ error: "Could not save call result" });
  }
});

app.listen(PORT, () => console.log(`LASIKA VIJAYA server listening on ${PORT}`));
