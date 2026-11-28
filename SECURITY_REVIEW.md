# Zikap security review — 2026-11-28

Scope: repository application code, public pages, customer/API Worker and admin Worker. This is a code review and regression check, not a penetration test or a guarantee of security.

## Existing protections checked
- Owner secrets remain server-side; customer and admin sessions use separate Secure/HttpOnly host-only cookies and hashed session tokens.
- Salted PBKDF2 passwords; recovery codes expire and are single-use. Customer minimum remains 8 characters; owner minimum remains 15.
- Per-customer project/report authorization, parameterized SQL, bounded request bodies, same-origin write checks and exact-origin API CORS.
- Admin service-binding proxy uses a route allowlist and server-held owner credentials.
- Signed Stripe webhooks validate payment details; receipt ownership cannot be claimed by email alone.
- Public website audit blocks private destinations and unsafe redirects. User-generated report/message content is rendered as text.
- Generic failure responses, no production debug telemetry, session revocation and reset throttling.

## Changes
- Corrected customer identity throttling: one mailbox is limited across source IPs, in addition to the existing IP limit. Mailbox values are hashed in limiter keys.
- HTTPS-only HSTS policy (one year, without extending to other subdomains), disabled unused browser capabilities and same-origin resource policy on both Workers, including errors, preflight and account assets.
- Public HTML CSP restricts executable scripts to local files and exact hashes of existing inline structured data. Blocks objects and base-URL changes; keeps existing inline styles. Public pages set a referrer policy.
- Committed npm lockfile for reproducible installs. Registry audit at review time: 0 reported vulnerabilities (142 dependencies, development tooling included).
- Added security regression tests and public CSP/hash checks. GitHub workflow runs tests, public checks and dependency audit on changes and weekly.

## Validation and boundaries
- Existing backend suite: 233 passing. Suite including added security checks and imported account fixture coverage: 248 passing.
- Public metadata/link check: 15 indexable pages. CSP check: 25 HTML documents.
- Scanned all 211 reachable commits for common private-key, live Stripe, GitHub and AWS token formats: no matches. This pattern-based scan cannot establish absence of every possible credential. No values were printed.
- Public GitHub Pages does not let repository code set arbitrary response headers. Its CSP/referrer protection is delivered in HTML; HTTP-only protections such as frame-ancestors/HSTS for zikap.site itself require host/Cloudflare configuration. Worker responses enforce their own headers.
- Cloudflare account MFA, account-level WAF, database backups/retention and provider secret inventories are external settings, not verified by this repository review.
- No real payment, production password guessing or destructive production test was performed.

References: OWASP HTTP Headers Cheat Sheet, https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html
