# WakeMind server

Accounts, subscription plans and usage analytics for the WakeMind app. It is never part of the alarm path: alarms are scheduled by Android on the phone and fire with no network.

Plain JavaScript (CommonJS), Node 22.11 or newer, Express 5, MongoDB with Mongoose.

## Run it

```powershell
cd D:\WakeMind\server
npm install
copy .env.example .env      # first time only, then fill in the values
npm run dev                 # restarts on file changes
```

`.env` is ignored by git. The server refuses to start if `MONGODB_URI` names the `ragDB` database.

Open http://localhost:3000/health. It answers `{"ok":true,"db":"up",...}` when the server and MongoDB are working, and status 503 when MongoDB is down.

## Test with the phone

With the phone connected over adb:

```powershell
adb reverse tcp:3000 tcp:3000
```

The phone's `http://localhost:3000` now reaches this server. Run the command again after every reconnect.

## Checks

```powershell
npm test
npm run lint
```

Tests use in-memory stores, so they need no database and no network.

## Routes in this milestone

| Route | Auth | Purpose |
| --- | --- | --- |
| `GET /health` | none | Server and database status |
| `GET /v1/config` | none | Minimum app version, offline grace days |
| `POST /v1/auth/google` | none | Google ID token to session tokens |
| `POST /v1/auth/refresh` | refresh token | Rotates the refresh token |
| `POST /v1/auth/logout` | refresh token | Ends the session |
| `GET /v1/me` | access token | The signed-in user and their plan |
| `GET /v1/billing/status` | access token | Plan: `trial`, `subscribed`, `grace`, `on_hold`, `pending` or `expired` |
| `POST /v1/billing/verify` | access token | Checks a Google Play purchase token and saves the plan |
| `POST /v1/billing/rtdn` | Google Pub/Sub push | Renewals, cancellations and refunds from Google Play |
| `POST /v1/auth/dev`, `POST /v1/dev/trial` | development only | Test sign-in and trial tools. Exist only when `DEV_LOGIN=true` |

Google sign-in answers 503 until `GOOGLE_WEB_CLIENT_ID` is set.

## Plans and trial

- A new user gets a 15-day free trial at first sign-in (`TRIAL_DAYS`). It is never reset.
- After that the user needs a Google Play subscription: monthly, quarterly or yearly (product `bdiscipline_pro`, base plans `monthly`, `quarterly`, `yearly`).
- The server decides access with `src/services/entitlementService.js`. Alarms never depend on it.
- Purchase checks stay off until `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` is set.

### Testing without Google

Set `DEV_LOGIN=true` and `BILLING_FAKE=true` in `.env`. The server refuses both when `NODE_ENV=production`.
A fake purchase token looks like `fake:<plan>:<state>:<daysUntilExpiry>`, for example `fake:yearly:active:300`.
States: `active`, `canceled`, `grace`, `on_hold`, `paused`, `pending`, `expired`.

## Layout

- `src/app.js` builds Express. `src/server.js` connects MongoDB and starts listening.
- `src/routes` are thin. `src/services` hold the rules. `src/stores` are the only code that touches the database.
- `tests/` runs against `src/stores/memoryStores.js`.

## Host it

Build command `npm ci --omit=dev`, start command `npm start`, health check path `/health`.

Set these on the host (not in a file in git):

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | MongoDB connection string with a database name |
| `JWT_SECRET` | at least 32 random characters, new for production |
| `GOOGLE_WEB_CLIENT_ID` | Web client ID |
| `TRUST_PROXY` | `true` when the host puts a proxy in front |

Leave `DEV_LOGIN` and `BILLING_FAKE` unset. To let your own testers switch plans, set `TEST_PLAN_EMAILS` to their Google emails, and remove it after testing. Allow the host's IP address in MongoDB Atlas under Network Access.

### On Vercel

`vercel.json` sends every request to `api/index.js`, so there is no start command. Add the variables above in the project settings and redeploy. Startup errors are in the function logs.
