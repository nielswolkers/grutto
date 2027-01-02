# Grutto school login — Microsoft Entra setup

The desktop UI and the Tauri OAuth popup are implemented. The St. Nicolaaslyceum record (DUO BRIN 14SE) is seeded in `school_directory` and its Microsoft 365 provider is intentionally `pending_setup`.

## Why sign-in cannot be switched on by code alone

Supabase Azure Auth requires a Grutto-owned Microsoft Entra app registration. The app registration is owned by a Microsoft tenant administrator; GitHub, Supabase database access and Cloudflare access cannot create it. Do not reuse a Microsoft first-party client ID.

## One-time Microsoft Entra registration

Ask the SVOAZ Microsoft administrator to create an app registration named **Grutto School Login**:

1. Supported account types: **Accounts in any Microsoft Entra directory (multitenant)**, so Grutto can support other schools later.
2. Platform: **Web**.
3. Redirect URI:
   `https://xkdzglssefrlzkbnzerd.supabase.co/auth/v1/callback`
4. Create a client secret and securely provide its **Value** to the Grutto administrator. Do not commit the secret to GitHub.
5. Microsoft Graph delegated permissions: `User.Read` and `Calendars.Read`. The latter is only used for the optional Outlook import.

## Supabase Auth provider

In Supabase Authentication → Sign In / Providers → Azure:

- Enable Azure.
- Client ID: the Entra Application (client) ID.
- Client Secret: the secret Value created above.
- Azure Tenant URL: `https://login.microsoftonline.com/common` for the multitenant app.

The Supabase Auth provider must request `email openid profile offline_access User.Read Calendars.Read`. Supabase requires the `email` scope.

Add this application return URL to the Supabase Auth URL allowlist:

`https://gruttostudy.pages.dev/auth`

## Verify SVOAZ school tenancy

The SVOAZ Microsoft administrator must provide the SVOAZ tenant ID (GUID). Never guess it from the school email domain.

After verifying the Entra registration and tenant ID, update only the St. Nicolaaslyceum provider row:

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

The login handler checks the selected school's configured provider. The Microsoft token's `tid` claim is compared against the stored tenant ID before the school can be marked verified. The Graph import also validates the token with Microsoft.

## Desktop flow

The desktop app asks Supabase for its OAuth URL, opens it in a dedicated Tauri webview window, intercepts the Grutto callback, and exchanges the authorization code in the main Grutto webview using the PKCE verifier already held by Supabase. The window never reads or stores the user's password. The OAuth URL and authorization code are not written to logs or Supabase tables.
