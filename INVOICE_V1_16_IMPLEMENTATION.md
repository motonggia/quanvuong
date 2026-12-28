# Hóa đơn QUÁN VUÔNG — A5 V1.16

## Decisions approved

- Use the approved original A5 HTML artwork, 148 × 210 mm, its embedded fonts and logos, and 18 table rows. Fill only actual items and leave the remaining rows empty.
- Invoice for existing authenticated ingredient/finished-product orders first. Future retail orders also require login, but retail ordering remains locked because there are currently no retail customers.
- Read existing customer display name, phone (account username), and address from the customer's account. Permit edits for this order and require delivery time selection. Store a snapshot with the order; do not silently change account profile.
- Human-readable invoice number QVYYYYMMDD-001; sequence increments for each order during the local Asia/Ho_Chi_Minh calendar day. Keep opaque order ID/request ID for integrity and idempotency.
- Customer can download a real A5 document and print it. After order commit, send the invoice image with full customer details only to the explicitly configured management Telegram private chat/group and internal Zalo reporting group. Do not publish publicly.
- Dynamic payment QR contains exact receiving bank account, confirmed invoice total, and invoice number; no fictitious QR or account.

## Implemented in this draft, not production

- Original V1.16 HTML copied byte for byte. No edits to the source artwork.
- Server-side rendering module, strict escaped data, real items and 18 rows, invoice code format, validation of delivery details and order totals, fail-closed payment guard, tests.
- Existing store routes, order endpoints, stock deductions, customer accounts, and messaging unchanged. The draft does not turn on invoice issuing or send anything.

## Required next integration work and gates

1. Add payment configuration on Vercel (production only; do not put values in Git):
   - QV_PAYMENT_BANK_BIN: official bank identifier for VietQR
   - QV_PAYMENT_BANK_NAME: displayed bank name
   - QV_PAYMENT_ACCOUNT: receiving account number (string, preserve leading zeros)
   - QV_PAYMENT_ACCOUNT_NAME: beneficiary name
   Generate payment QR server-side from the authoritative invoice, validate the QR schema and decode/verify account, exact amount and code using known test values. Do not generate an invoice with an unconfigured/invalid account. Confirm owner checks beneficiary on their banking app before enabling.
2. Current business order source is Google Sheets through signed Apps Script, not GitHub and not new Supabase order tables. Create a private invoice ledger (e.g. HOA_DON) with immutable order ID, invoice number, customer/delivery snapshot, order total and messaging status; allocate sequence and append metadata in the same Apps Script LockService + Sheets atomic batch as order commit. Retries must return identical invoice number; do not reassign codes on reprints; old orders lacking invoice metadata should remain downloadable as order history, not falsely reconstructed. Update and deploy Apps Script bridge and test compatibility before Vercel production. Reserve separate catalog and inventory behavior for future retail, disabled for now.
3. Extend customer portal checkout to show and prefill existing authenticated account display_name, username, address. Validate contact/delivery server-side and freeze immutable order snapshot. Add authenticated invoice endpoint, access only own order or administrator, no-store, no public file URLs, unique filename. Show download A5 PDF / print buttons and test mobile/desktop. Use a verified server-side renderer for PDF and PNG/JPG; check no clipped address/long product names or monetary columns in original page geometry and embedded fonts.
4. Telegram configured already. Use authenticated bot endpoint to upload actual image bytes, not a public invoice URL; only configured group and manager. Keep order notification and stock functionality intact. Store durable per-destination delivery state with idempotency; failed messaging must not undo or re-submit orders.
5. Zalo bridge not configured in Vercel. Establish an authenticated transport to existing Zalo bot on VPS and confirm it can deliver images to the fixed internal reporting group. No credentials/customer data in Git or logs. Only enable after verified delivery with labeled synthetic test content.
6. Test order types, delivery fields, midnight sequence rollover and concurrent/retried orders; totals, QR, images, A5 layout, access controls, and error recovery. Ship from test branch only after all gates pass.

The payment QR and real customer notification flow are deliberately unavailable in this draft. No live orders, real customer data, or bank transfers should be used to test the renderer.

## Current implementation

The draft now includes the authenticated invoice PDF/PNG route, profile-prefilled checkout (only enabled with QV_INVOICE_ENABLED=true), private Apps Script HOA_DON ledger, atomic invoice number allocation, offline VietQR 1.2.0, independent QR scanner + CRC check, Telegram and Zalo multipart image transport, and durable per-target dispatch state. It does not create a public URL for any invoice. To remain compatible with bank memo character restrictions, the invoice number keeps its hyphen while transfer memo removes it, displayed explicitly in the payment block.

VPS bot credentials are not in Vercel. To send Zalo images directly through its documented sendPhoto endpoint, configure ZALO_BOT_TOKEN and ZALO_REPORT_CHAT_ID (actual internal group chat ID, not invite URL) in Vercel encrypted production scope. Until both are configured, Zalo ledger states remain pending. Telegram existing credentials are reused. A live test only sends clearly labeled synthetic data and never places any order.

Deployment gate: first deploy the updated Apps Script as a new version of the existing deployment, initialize the HOA_DON tab, then set QV_INVOICE_ENABLED=true on Vercel for production. Set QV_INVOICE_TEST_COMMIT to one specific release commit if a one-time synthetic live photo test is desired. Production build checks actual configured QR and bridge capability before deployment. Set QV_INVOICE_ENABLED=false + redeploy if rollback is required. Old orders remain in order history and are not retroactively fabricated into invoices.
