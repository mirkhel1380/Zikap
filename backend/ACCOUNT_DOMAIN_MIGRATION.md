# Customer account address migration

Target: https://zikap.site/account/

The public site currently uses GitHub Pages behind Cloudflare and the existing zikap Worker serves the customer application. Keep the public homepage on its present origin; do not assign the whole root hostname as a Worker Custom Domain.

## Prepared compatibility

Customer catalog requests now use `/account-api/catalog`. Account assets and every customer API (including OAuth callbacks) fit under one `/account*` Worker route. `/catalog` remains available for the public website and old clients. Host-only secure session cookies and same-origin authorization checks are unchanged. Both existing and branded origins remain supported during cutover.

## Required configuration, in order

1. Add `https://zikap.site/account-api/oauth/google/callback` to the existing Google Web OAuth client's authorized redirect URIs. Keep its workers.dev callback while old links remain live.
2. If/when Apple is configured, add `zikap.site` to its website domains and `https://zikap.site/account-api/oauth/apple/callback` to its return URLs.
3. In the existing **zikap** Worker, add the Route `zikap.site/account*` for zone `zikap.site`. Use the Route option, not a Custom Domain. The root DNS record must remain proxied. Select failure-closed behavior when offered.
4. Verify `/account/`, `/account-api/status`, `/account-api/catalog`, account assets, same-origin session creation, and a real Google login before changing public account links.
5. Then update public account links, website-audit handoff, owner notification links and admin customer-account shortcuts to `https://zikap.site/account/`. Keep old receipt/payment-return links operational during migration.
6. Manage the route in the Cloudflare dashboard and keep `route`/`routes` absent from wrangler.jsonc. Cloudflare documents this as the dashboard-managed routing mode. Verify the route remains active after the cutover deployment.

Existing sessions belong to the old host. Customers will sign in once on the new domain; never move session or receipt tokens in redirect URLs. Keep provider scopes limited to basic identity. Do not disable workers.dev while public tools, webhooks, old receipts or admin service bindings still depend on the existing API.
