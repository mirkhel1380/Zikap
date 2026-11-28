# Google and Apple customer sign-in

The customer UI and server flow are implemented. A provider becomes available only after its runtime configuration and additive D1 schema are present. No credential belongs in static JavaScript, Git, screenshots, or chat.

## Google

Use a Web application OAuth client in the existing Google Cloud project. Publish/approve the consent screen for the intended audience; a Testing app is restricted to its test users.

Authorized redirect URI (exact):
`https://zikap.m-mirkhel20.workers.dev/account-api/oauth/google/callback`

Set encrypted secrets on the **zikap** Worker:
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`

Requests use authorization code flow with S256 PKCE, state, nonce, and only openid/email/profile scopes. Gmail inbox access is never requested.

## Apple

Use the existing Sign in with Apple Services ID, associated primary App ID and Sign in with Apple key. Register the account hostname `zikap.m-mirkhel20.workers.dev` and exact return URL:
`https://zikap.m-mirkhel20.workers.dev/account-api/oauth/apple/callback`

Set encrypted secrets on the **zikap** Worker:
- `APPLE_CLIENT_ID` — Services ID
- `APPLE_TEAM_ID`
- `APPLE_KEY_ID`
- `APPLE_PRIVATE_KEY` — complete .p8 PEM contents (real newlines or escaped \n)

The server signs a five-minute Apple client-secret JWT at exchange time. The private key never leaves the server. Apple returns a cross-site form POST; only this exact callback is exempted from the normal origin check, and still requires an unexpired, single-use, browser-bound state plus verified provider identity. Its short-lived flow cookie is SameSite=None; the actual customer session remains SameSite=Lax.

If using Apple Hide My Email, register/verify notification email sources with Apple's relay service so password resets and service emails can reach relay addresses.

## Deploy and verify

`npm run deploy` applies `0016_social_login.sql` before deployment. Optional provider build secrets are securely forwarded to the primary Worker over stdin; they never go to the separate admin Worker. Runtime secrets can also be entered directly in the primary Worker's Variables and Secrets panel. Do not create a second OAuth credential unnecessarily.

`GET /account-api/oauth/providers` exposes readiness booleans only. It does not disclose client IDs, keys, tokens or user information.

New provider users receive normal customer sessions. Existing password accounts are deliberately not merged merely by matching email: sign in once using the password and connect the provider from My account → Security. Apple private relay addresses can be linked to the existing account in the same way. Password recovery can establish a local password for provider-created accounts. Social login grants no admin access.

Validation: signed Google/Apple fixture ID tokens, nonce/audience/issuer/signature checks, cross-IP-safe throttling, same-origin consent, callback replay/expiry/browser binding, explicit linking and credential invalidation, and deployment secret isolation. A real provider login still needs to be tested after configuration by its account owner.

Official references:
- https://developers.google.com/identity/openid-connect/openid-connect
- https://developer.apple.com/help/account/capabilities/configure-sign-in-with-apple-for-the-web
