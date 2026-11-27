# LASIKA VIJAYA – Sarvam Batch Calling Server

## 1. ಮುಖ್ಯ ವಿಷಯ
ಈ Node.js server Firebase Firestore ನ `AI_Call_Contacts` collection ಓದುತ್ತದೆ.
Sarvam Indus ಗೆ campaign ರಚಿಸಿ, `cohorts/stream` ಮೂಲಕ contacts ಕಳುಹಿಸುತ್ತದೆ.
Sarvam call webhook ಬಂದಾಗ `AI_Call_History` collection ನಲ್ಲಿ text transcript ಮತ್ತು call status ಉಳಿಸುತ್ತದೆ.

**ಆಡಿಯೋ ಫೈಲ್ download/store ಮಾಡುವ ಕೋಡ್ ಇಲ್ಲ.** Sarvam Agent/Workspace ನಲ್ಲಿ call recording ಅನ್ನು ಪ್ರತ್ಯೇಕವಾಗಿ OFF ಮಾಡಬೇಕು.

## 2. Firestore contact ದಾಖಲೆ
ಪ್ರತಿ document (ಉದಾ. `parent001`) ನಲ್ಲಿ ಈ fields ಇರಲಿ:

- `parentName`: string
- `mobileNumber`: string (10-digit ಅಥವಾ +91...)
- `callConsent`: boolean (ಪೋಷಕರ ಸ್ಪಷ್ಟ ಅನುಮತಿ ಪಡೆದಿದ್ದರೆ ಮಾತ್ರ true)

ಉದಾಹರಣೆ:
```json
{
  "parentName": "Anjali",
  "mobileNumber": "9876543210",
  "callConsent": true
}
```

ಮೊದಲು ನಿಮ್ಮದೇ ಪರೀಕ್ಷಾ ಸಂಖ್ಯೆಯ contact ಗೆ ಮಾತ್ರ `callConsent: true` ಹಾಕಿ. ಉಳಿದವರ ಅನುಮತಿ ಸಿಗುವವರೆಗೆ false ಆಗಿರಲಿ.

## 3. Sarvam Agent variable
Sarvam Agent ನಲ್ಲಿ `parentName` ಎಂಬ variable ಇರುವುದನ್ನು ಪರಿಶೀಲಿಸಿ.
ಇಲ್ಲದಿದ್ದರೆ Agent ನಲ್ಲಿ ಅದನ್ನು ಸೃಷ್ಟಿಸಿ ಅಥವಾ `.env` ಯಲ್ಲಿನ `SARVAM_PARENT_NAME_VARIABLE` ಅನ್ನು ನಿಮ್ಮ Agent ನ ನಿಖರ variable ಹೆಸರಿಗೆ ಬದಲಿಸಿ.

## 4. Server deploy
1. ಈ ZIP ಅನ್ನು extract ಮಾಡಿ.
2. Node.js 20 ಅಥವಾ ಹೊಸ version ಬಳಸಿ.
3. `npm install` ಓಡಿಸಿ.
4. `.env.example` ನಕಲಿಸಿ `.env` ಮಾಡಿ.
5. Sarvam API Key, Firebase service account JSON ಮತ್ತು ಉಳಿದ values ತುಂಬಿ.
6. `npm start` ಮೂಲಕ local test ಮಾಡಿ.
7. Server ಅನ್ನು Render / Railway / ನಿಮ್ಮ HTTPS Node host ಗೆ deploy ಮಾಡಿ.
8. Deploy ಆದ ನಂತರ ನಿಜವಾದ HTTPS domain ಅನ್ನು `PUBLIC_BASE_URL` ಗೆ ಹಾಕಿ; ನಂತರ redeploy ಮಾಡಿ.

## 5. Test call
Android app ನಿಂದ Firebase signed-in user token ಜೊತೆಗೆ:
```http
POST /api/campaigns/start
Authorization: Bearer FIREBASE_ID_TOKEN
Content-Type: application/json
```
Body:
```json
{
  "mode": "test",
  "testDocumentId": "parent004"
}
```
`parent004` ನಿಮ್ಮದೇ ಪರೀಕ್ಷಾ ಸಂಖ್ಯೆ ಆಗಿದ್ದರೆ ಮಾತ್ರ ಬಳಸಿ. ಆ document ನಲ್ಲಿ `callConsent: true` ಇರಬೇಕು.

## 6. ಎಲ್ಲ 5 contacts
ಪರೀಕ್ಷೆ ಯಶಸ್ವಿಯಾದ ನಂತರ, ಉಳಿದ ಪ್ರತಿಯೊಬ್ಬ ಪೋಷಕರ ಅನುಮತಿ ದಾಖಲಿಸಿ (`callConsent: true`).
ನಂತರ:
```json
{ "mode": "all" }
```

## 7. Schedule
`.env` ಯಲ್ಲಿ:
- `CAMPAIGN_START_TIMESTAMP`
- `CAMPAIGN_END_TIMESTAMP`

ಇವು ISO 8601 ಸಮಯವಾಗಿರಬೇಕು. ಉದಾಹರಣೆಗೆ `2026-11-30T09:00:00+05:30`.
Campaign scheduled ಆಗುತ್ತದೆ; ಕರೆಗಳು allowed days/time ಒಳಗೆ ಮಾತ್ರ ಹೋಗುತ್ತವೆ.

## 8. ಸುರಕ್ಷತೆ
- Sarvam API Key ಅನ್ನು Android app ನಲ್ಲಿ ಎಂದಿಗೂ ಇಡಬೇಡಿ.
- Firebase service account JSON ಅನ್ನು GitHub ಗೆ upload ಮಾಡಬೇಡಿ.
- `.env` ಅನ್ನು GitHub ಗೆ commit ಮಾಡಬೇಡಿ.
- Android app Firebase Authentication ID token ಕಳುಹಿಸಬೇಕು.
- `WEBHOOK_TOKEN` ಅನ್ನು ಉದ್ದವಾದ random secret ಆಗಿ ಇಡಿ.
- ಪರೀಕ್ಷೆಯ ಮೊದಲು Agent ಮತ್ತು telephony connection ಸರಿಯಾಗಿದೆಯೇ ಪರಿಶೀಲಿಸಿ.

## 9. Collections
- `AI_Call_Contacts`: contact data + callConsent + latest call status
- `AI_Call_History`: attempt-wise call status + text transcript only
- `AI_Campaign_Requests`: campaign/cohort IDs and queue details
