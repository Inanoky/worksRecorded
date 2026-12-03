# TGEM approval notifications

The first channel is email. When organization notifications and the assigned
recipient are both enabled, activating an approval step records one durable
notification in the same transaction as the approval change. After commit,
the application starts a Workflow run for that notification. This covers manual
submission, automatic approval starts and each handoff to the next approver.
There is no notification cron or periodic invoice scanner. Waiting steps receive
nothing. A completed notification never becomes a reminder.

The workflow immediately checks eligibility and sends through Resend when the
saved schedule and limits allow it. Durable sleeps handle quiet hours, rate limits
and provider retry delays without keeping the original request open. Deterministic
workflow ownership, database leases and provider idempotency prevent duplicate
sends when an event is retried.

Notification rules live in `TgemApprovalNotificationSettings`, one record per
organization, and are managed in **Organization settings → Invoice approval
notifications** (`/dashboard/settings`). Notifications default to disabled until
an organization administrator saves an enabled configuration. There is no
business-policy environment-variable switch.

The same organization settings form shows only explicitly added notification
recipients. An organization administrator chooses active members from a separate
picker and adds them to the list with a delivery address. Adding and saving
enables that recipient; removing and saving disables them while retaining their
stored address and delivery history. Saving an empty list disables all recipients
in that organization. A settings-only request that omits the list preserves it.
Preferences live in `TgemApprovalNotificationRecipientSettings` under organization
and user IDs. Every user starts disabled, including new users added later.
The account email is suggested and can be reused or replaced; it is never an
implicit delivery fallback. Added recipients require a valid address.
Non-administrators cannot view the recipient list or edit its addresses.

Active organization members can view the settings. Editing requires the full
organization-level TGEM Administrator permission set; project-only Administrator
access does not grant this. The server derives organization identity from the
authenticated user, validates every change, checks an optimistic revision and
records previous and next rules in the organization access audit. Saving refreshes
the settings cache and wakes pending workflows. A shared organization transaction
lock coordinates settings changes with step activation so enabling notifications
cannot miss a concurrently activated step. Sent jobs are never reset or resent
by a settings change.

Enabling or saving enabled settings also queues existing current steps that have
no email notification and an enabled recipient. **Retry queued notifications** performs the same recovery
explicitly for that organization, including failed workflow starts or a process
interruption between database commit and Workflow admission. Each recovery
handles up to 100 current steps and 100 pending jobs; repeat it for larger
backlogs. No periodic recovery scan runs in the background.

Local development and production have separate Workflow storage even when they
share the invoice database. A notification queued locally can therefore have a
saved database due time while its timer exists only on the development machine.
Deploying code does not transfer that timer. After a first deployment or a local
test against the shared database, open organization settings on the production
site and use **Retry queued notifications** to give its pending jobs a production
workflow. This keeps the original notification IDs, eligibility checks and
provider idempotency keys; it never resets approval steps or sent notifications.

Messages are in Latvian and contain an opaque eight-character reference and a
link to the specific invoice in the approval workspace. They omit supplier,
project name, invoice number, amounts, bank details, document URLs and attachments.
The link requires the normal authenticated TGEM account and current project
permissions; it grants no access and performs no approval. An unavailable target
shows an unavailable message rather than silently opening another invoice.
Opening a linked invoice revalidates a warm project cache so a new approval is
not hidden behind an older cached list.

The React Email design lives in `components/email/TgemApprovalEmail.tsx`: a
responsive 600-pixel card, TGEM blue accent, Latvian action heading, opaque
reference panel and one **Atvērt dokumentu** button. It uses system fonts and
no remote images. The sender provides both HTML and plain text.

## Sending policy

- The default schedule is Monday–Friday, 09:00 inclusive to 18:00 exclusive in
  `Europe/Riga`, including daylight saving changes. Administrators choose the
  sending days and start/end times, including minutes, in organization settings.
  Overnight windows and an empty day selection are rejected. Outside the saved
  schedule, notifications wait until its next opening.
- One accepted email per approval turn; no automatic reminders. A new approval
  round or a newly current step is a new turn.
- Default rolling limits on reserved provider attempts are three per recipient
  per hour, ten per recipient per 24 hours and 100 per organization per 24 hours.
  Rate-limit fields are not exposed in the settings UI; existing stored values
  are preserved when the schedule or recipient list changes. Valid stored bounds
  are 1–20/hour, 1–100/day per recipient and 1–200/day per organization; the daily
  recipient limit cannot be below the hourly limit. An internal service-wide ceiling of 200 attempts per
  24 hours remains enforced. Failed requests also consume a slot. Deferred jobs
  remain queued.
- Each workflow handles one notification, with a ten-second provider request
  timeout, five-minute recoverable leases and five delivery attempts.
- Pending jobs expire after seven days. Once delivery is attempted, ambiguous
  retries stop after 23 hours, within Resend's 24-hour idempotency window.
- Permission, active-user identity, organization, current approval step and round,
  invoice status and archive status are checked again when claiming delivery.
  Reset, rejection, completed approval, reassignment and lost access suppress
  stale notifications. A recipient email change stops an existing retry.

Both the organization switch and recipient preference are checked before
queueing, during the delivery claim and immediately before the provider request.
Disabling a user leaves unsent jobs paused; re-enabling and saving resumes only
still-current eligible turns. Changing an address before the first outbound
request uses the latest saved address. Changing it after an attempted request
stops that notification rather than retrying its idempotency key to a different
address. Sent notifications are never reset.

The latest saved enabled state and schedule are read during the claim and again
immediately before the outbound request. Pausing notifications keeps pending
jobs queued. If a claim is paused or crosses into quiet hours, it returns to the
queue without consuming a delivery attempt or starting its provider retry
window. Its reserved rate-limit slot is retained conservatively. Saving enabled
settings or using the retry control restarts paused workflows.

Database uniqueness prevents duplicate queue entries. A short advisory-locked
claim transaction serializes claims and rate-limit reservations across workflow
instances. Email delivery happens after that transaction. Retries reuse the same
stored payload and provider idempotency key, including after a successful send
whose database acknowledgement failed. A stale lease holder cannot overwrite
the current claim. The eligibility check precedes the outbound request; a human
can still change an approval while a provider request is already in flight.

The queue is server-only, with row-level security and API-role privileges revoked.
It records delivery state, safe failure codes and provider message IDs.
Invoice audit events record attempts, provider acceptance, failures and skipped
notifications without copying addresses or document contents. Provider acceptance
is recorded as sent; this does not establish inbox delivery or that a user read it.
The provider retry guarantee is documented in
[Resend's idempotency documentation](https://resend.com/docs/dashboard/emails/idempotency-keys).

## Rollout

1. Apply the forward migrations `20261130120000_add_tgem_approval_notifications`,
   `20261130130000_add_tgem_organization_notification_settings` and
   `20261130140000_add_tgem_notification_recipient_settings` with explicit production
   approval, following `DATABASE_MIGRATIONS.md`, and deploy the matching Prisma
   client and application.
2. Configure `RESEND_API_KEY`. Verify that the sending domain is
   authorized in Resend. The default sender is
   `TGEM <noreply@updates.worksrecorded.com>`. Provider credentials remain server
   infrastructure; business rules are stored in organization settings. Deploy
   the generated Workflow bundle with the application.
3. The application origin is `https://www.worksrecorded.com`. Links never include
   authentication credentials or an approval token.
4. An organization TGEM administrator opens `/dashboard/settings`, reviews the
   sending schedule, enables approval emails, adds recipient users
   and their delivery addresses, and presses Save.
   Disabling them here pauses delivery for that organization.
5. Verify one real permitted recipient, quiet-hour deferral, the next approver,
   an already-completed approval, duplicate event dispatch and the invoice
   landing link. Verify disabled recipients receive no email and custom addresses
   are respected. Existing current TGEM steps are queued for enabled recipients, so
   review any backlog before enabling. Rolling limits apply to that backlog.
   Organization settings start disabled even if an old server flag was enabled.

Local verification mocks email delivery and does not send real messages or apply
migrations. WhatsApp approval notifications are not enabled by this engine.
Adding that channel requires a separate sender with its own customer-message
window and approved-template policy.
