# Sign-in: how it works, what can be added, what is left out

Read this before any change to login, sessions, tokens or passwords, and when someone asks "how does auth work here?".

## What every project has

| Part | Where | Why |
|---|---|---|
| Password hash: bcrypt, cost `password.hashRounds` | `common-libs/utils/password.ts` | slow and salted: a stolen table cannot be reversed quickly |
| Access token: JWT, 15 minutes, carries the session id (`sid`) | `modules/authentication/auth.service.ts` | short, so a stolen one dies soon; no database read to check it |
| Refresh token: JWT with its own secret; only its SHA-256 is stored, on the `Session` row | `auth.service.ts`, `common-libs/session` | a database leak gives no working token |
| Rotation with reuse detection: each refresh token works once; an old one signs the user out everywhere | `SessionService.rotate` (one conditional update) | a copied token is noticed and stopped |
| One session per device; logout one device, list devices, sign out all others | `/v1/auth/logout`, `/v1/auth/sessions` | |
| Every request checks the session and role, cached 60 s | `SessionGuard`, `SessionService.resolve` | logout, deactivation and role changes work on the next request |
| Rate limits per address, and per route for login, register, refresh | `common-libs/redis` | slows guessing and abuse |
| Same message for "no such email" and "wrong password" | `AuthService.signIn` | does not reveal which emails have accounts |
| Logs masked: tokens, secrets, full emails | `common-libs/logger` | a log file never holds a working token |

## Pieces: added only when the user says yes

`npx @beastab/agent-workflow-kit starter add <piece>` in the project folder. Ask the user first, with this table.

| Piece | Adds | Choose it when |
|---|---|---|
| `long-session` | refresh lasts 30 days (sliding: every refresh renews it), hard end after 90 days (`Session.expiresAt`) | "stay signed in for 30 days", "how long can a stolen token live?" |
| `login-lockout` | 5 wrong passwords in 15 minutes lock that account for 15 minutes (429); unknown emails counted the same, with a dummy hash so timing is the same | brute force, credential stuffing from many addresses |
| `mail` | outbox table + worker: retries with backoff, sent once across API copies, never inside a request | any mail (reset, verify, notices) |
| `password-reset` (adds `mail`) | forgot (same answer for every email, 3 links an hour) and reset (one-time 30-minute hashed token, then every device signed out) | "forgot password" |

After adding: run the steps the command prints (migration, `.env`), then `npm run check && npm run test:e2e`.

## Left out on purpose (say so when asked)

| Topic | Where it belongs | Short answer |
|---|---|---|
| Bot sign-ups, CAPTCHA | the edge: WAF and domain or CDN settings (bot rules, IP reputation, challenge pages) | stopped before it reaches the API; the API keeps its rate limits and lockout |
| MFA (TOTP, WebAuthn) | a later piece | after the password check answer "MFA required" instead of tokens; verify the code; then open the session |
| Refresh token in an httpOnly cookie, CSRF tokens | the web app's choice | today tokens go in the body, which suits mobile apps; for a browser keep the access token in memory, never in localStorage |
| Social login (OAuth) | a later piece | Authorization Code + PKCE; link to an existing user only when both sides have a verified email |

## Answers worth having ready

- **Revoke a JWT at once?** It carries `sid`; `SessionGuard` refuses a revoked session on the next request (the cache entry is set to "revoked" at once).
- **User comes back after 10 days?** Access token expired: 401, the client calls `/v1/auth/refresh-token`, gets a new pair. After the refresh lifetime or the hard end: sign in again.
- **Two tabs refresh at once?** Rotation lets one win; the other looks like reuse. The client should run one refresh at a time and share the result between tabs.
- **Capacity:** about 100 ms of CPU per bcrypt check at cost 10. 5,000 logins a minute is 83 a second, about 8 cores; the API is stateless, so add copies.
