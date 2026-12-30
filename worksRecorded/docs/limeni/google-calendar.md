# Līmeni Grafiks and Google Calendar

Each Līmeni user can authorize one separate calendar named **LĪMENI – Darbu grafiks**. Every dated, unarchived work in Grafiks is included across all projects, regardless of chart filters, assignment or completion. One work produces one all-day event. Its final planned day is included. WorksRecorded is the source of truth.

## Activation

1. Enable the Google Calendar API in a dedicated Google Cloud project. Configure the OAuth consent screen and a web application client. Register `https://www.worksrecorded.com/api/limeni/grafiks/calendar/callback` as an authorized redirect URI. Use the actual signed-in site origin if different. The [Google Calendar scope](https://developers.google.com/workspace/calendar/api/auth) is `https://www.googleapis.com/auth/calendar.app.created`. Set the intended OAuth audience and allow pilot accounts if using test mode.
2. Store `LIMENI_GOOGLE_CLIENT_ID`, `LIMENI_GOOGLE_CLIENT_SECRET` and `LIMENI_CALENDAR_KEY` as server-only variables. The key must be 32 random bytes, base64 encoded. Keep it stable across deployments so existing access remains readable. Set `LIMENI_CALENDAR_ORIGIN` to the canonical site origin without a trailing slash if different from `https://www.worksrecorded.com`. Confirm that `CRON_SECRET` is configured. Keep preview environments separate from production accounts and secrets.
3. Follow [the production migration workflow](../../DATABASE_MIGRATIONS.md) for `20261228120000_limeni_calendar` and deploy the matching client and code. Check migration status before and after deployment.
4. Sign in to Līmeni and choose **Grafiks → Google Calendar → Savienot ar Google Calendar**. Complete Google consent. Verify the event count, project links and planned date range. Use **Sinhronizēt tagad** to check a second pass creates no duplicates.

## Operation

A successful connection queues the initial sync. Schedule changes in Grafiks or Izpildshēmas queue a background refresh after the response. A scheduled check every five minutes also reconciles missed changes, contacts, archived work and failed runs. Each run checks current Grafiks access. It only updates events tagged with that user's feed and a plan ID. Calendar changes never write back into WorksRecorded.

**Atvienot** stops sync and removes stored credentials. Existing Google events stay in place. Reconnecting to the same account reuses the saved calendar when available. A revoked Google grant requires renewed consent. A user who loses Grafiks access is removed from scheduled sync. Calendar sharing and copies already in Google remain under the user's control.
