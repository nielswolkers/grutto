import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';

const schema = z.object({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(1024),
});

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

const sha256 = async (value: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
  ).map(v => v.toString(16).padStart(2, '0')).join('');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return reply({ error: 'Niet toegestaan' }, 405);

  try {
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return reply({ error: 'Ongeldige gebruikersnaam of wachtwoord' }, 400);

    const username = parsed.data.username.replace(/^@/, '').toLowerCase();
    if (!/^[a-z0-9_]+$/.test(username)) {
      return reply({ error: 'Ongeldige gebruikersnaam of wachtwoord' }, 401);
    }

    const url = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!url || !serviceKey || !anonKey) {
      return reply({ error: 'Inloggen is tijdelijk niet beschikbaar' }, 503);
    }

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const ip = req.headers.get('cf-connecting-ip')
      || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
      || 'unknown';

    for (const bucket of [`name:${username}`, `ip:${ip}`]) {
      const { data: allowed, error } = await admin.rpc('consume_login_attempt', {
        bucket_key: await sha256(bucket),
      });
      if (error) return reply({ error: 'Inloggen is tijdelijk niet beschikbaar' }, 503);
      if (!allowed) return reply({ error: 'Te veel pogingen. Probeer het over 15 minuten opnieuw.' }, 429);
    }

    // Most accounts have a profiles row. Older/incomplete accounts may only have
    // the username in Auth metadata, so include both sources without exposing emails.
    const candidates = new Map<string, string>();

    const { data: profiles } = await admin
      .from('profiles')
      .select('user_id')
      .eq('username', username)
      .limit(2);

    for (const profile of profiles || []) {
      const { data } = await admin.auth.admin.getUserById(profile.user_id);
      const email = data.user?.email;
      if (email) candidates.set(profile.user_id, email);
    }

    const { data: page, error: listError } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    if (listError) {
      console.error('Could not inspect Auth username metadata:', listError.message);
    } else {
      for (const user of page.users) {
        const metadataUsername = String(user.user_metadata?.username || '')
          .trim()
          .toLowerCase();
        if (metadataUsername === username && user.email) {
          candidates.set(user.id, user.email);
        }
      }
    }

    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Keep a comparable Auth response for unknown usernames without revealing whether
    // an account exists. A random invalid address cannot authenticate.
    const candidateEmails = candidates.size
      ? Array.from(candidates.values())
      : [`${crypto.randomUUID()}@invalid.local`];

    const validSessions = [];
    for (const email of candidateEmails) {
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password: parsed.data.password,
      });
      if (!error && data.session) validSessions.push(data.session);
    }

    // If duplicate legacy usernames match more than one account, don't guess which
    // account the user intended to access.
    if (validSessions.length !== 1) {
      return reply({ error: 'Ongeldige gebruikersnaam of wachtwoord' }, 401);
    }

    return reply({
      access_token: validSessions[0].access_token,
      refresh_token: validSessions[0].refresh_token,
    });
  } catch (error) {
    console.error('Username login failed:', error instanceof Error ? error.message : 'unknown error');
    return reply({ error: 'Inloggen is tijdelijk niet beschikbaar' }, 500);
  }
});
