# Grutto Microsoft sign-in and Outlook calendar connection

## Separate permissions

Microsoft is a standalone sign-in option in Grutto. Signing in requests only the basic identity scopes:

- `email`
- `openid`
- `profile`

This does not request Outlook calendar access.

When a signed-in user later chooses **Account → Integraties → Microsoft 365 Agenda → Agenda koppelen**, Grutto separately requests:

- `User.Read`
- `Calendars.Read`

The calendar flow checks that the Microsoft account matches the Azure identity linked to the active Grutto account, reads the calendar events, and stores the events in Grutto. Microsoft access tokens are not stored. Calendar connection metadata (Microsoft subject ID, email/display name and sync timestamps) is stored in `microsoft_calendar_connections`. Users can trigger a new sync or disconnect and remove imported Microsoft events.

Delegated permissions can generally be granted by users only where their organization's Entra consent policy allows it. Some tenants restrict user consent or require administrator approval; Grutto cannot override that policy.

## Entra application

Register one Grutto app in Microsoft Entra:

1. Supported account types: **Any Entra ID Tenant + Personal Microsoft accounts** (or multitenant organizational accounts if personal Microsoft accounts should be excluded).
2. Platform: **Web**.
3. Redirect URI:
   `https://xkdzglssefrlzkbnzerd.supabase.co/auth/v1/callback`
4. Create a client secret and store its **Value** securely in Supabase. Never commit it to GitHub.
5. Microsoft Graph delegated permissions: `User.Read` and `Calendars.Read`. These are requested in the relevant account-link/calendar flows, not on ordinary sign-in.

## Supabase Auth provider

In Supabase Authentication → Sign In / Providers → Azure:

- Enable Azure.
- Client ID: the Entra Application (client) ID.
- Client Secret: the secret Value.
- Azure Tenant URL: `https://login.microsoftonline.com/common`.

Add this application return URL to the Supabase Auth URL allowlist:

`https://gruttostudy.pages.dev/auth`

## School verification

The St. Nicolaaslyceum directory record (DUO BRIN 14SE) has a separate Azure school-provider row. Its status remains `pending_setup` until the SVOAZ tenant ID has been confirmed. This school-specific verification is not required for the general Microsoft sign-in button; it is required to mark a selected school identity as verified.

After the school's tenant ID has been confirmed, update only the St. Nicolaaslyceum provider row:

```sql
update public.school_auth_methods
set status = 'active',
    tenant_id = '<SVOAZ-TENANT-GUID>',
    updated_at = now()
where school_id = (
  select id from public.school_directory
  where sector = 'VO' and institution_code = '14SE'
)
and provider = 'azure';
```

Never guess a tenant ID from an email domain.

## Desktop flow

The desktop app uses a dedicated Tauri OAuth popup for Microsoft sign-in. The popup returns the authorization code to the main Grutto webview; it does not read or store the user's password.
