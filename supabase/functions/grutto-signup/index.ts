import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

const schema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(6).max(128),
  full_name: z.string().trim().min(2).max(100),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/),
  school_name: z.string().trim().max(160).nullable().optional(),
});

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return reply({ error: 'Niet toegestaan.' }, 405);

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return reply({ error: 'Controleer je naam, e-mailadres, gebruikersnaam en wachtwoord. Het wachtwoord moet minimaal 6 tekens bevatten.' }, 400);
  }

  const input = {
    email: parsed.data.email.toLowerCase(),
    password: parsed.data.password,
    fullName: parsed.data.full_name,
    username: parsed.data.username,
    schoolName: parsed.data.school_name || null,
  };

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !serviceKey || !anonKey) {
    return reply({ error: 'Registratie is tijdelijk niet beschikbaar.' }, 503);
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const ip = req.headers.get('cf-connecting-ip')
      || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
      || 'unknown';

    // Reuse the database-backed 10-attempt / 15-minute limiter used by username login.
    for (const key of [`signup-email:${input.email}`, `signup-ip:${ip}`]) {
      const { data: allowed, error: limitError } = await admin.rpc('consume_login_attempt', {
        bucket_key: await sha256(key),
      });
      if (limitError) {
        console.error('Signup rate-limit check failed:', limitError.message);
        return reply({ error: 'Registratie is tijdelijk niet beschikbaar.' }, 503);
      }
      if (!allowed) return reply({ error: 'Te veel registratiepogingen. Probeer het over 15 minuten opnieuw.' }, 429);
    }

    const { data: usernameAvailable, error: usernameError } = await admin.rpc('is_username_available', {
      p_username: input.username,
    });
    if (usernameError) {
      console.error('Username availability check failed:', usernameError.message);
      return reply({ error: 'Gebruikersnaam controleren is tijdelijk niet mogelijk.' }, 503);
    }
    if (!usernameAvailable) return reply({ error: 'Deze gebruikersnaam is al in gebruik.' }, 409);

    // Admin creation explicitly confirms the email address. No confirmation email or
    // SMTP provider is needed; the account can sign in immediately.
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
      user_metadata: {
        full_name: input.fullName,
        username: input.username,
        school_name: input.schoolName,
      },
    });

    if (createError || !created.user) {
      const message = (createError?.message || '').toLowerCase();
      if (message.includes('already') || message.includes('exists') || message.includes('registered')) {
        return reply({ error: 'Dit e-mailadres is al geregistreerd. Probeer in te loggen.' }, 409);
      }
      console.error('Admin user creation failed:', createError?.message || 'No user returned');
      return reply({ error: 'Account aanmaken is mislukt. Probeer het opnieuw.' }, 400);
    }

    const userId = created.user.id;
    const cleanup = async () => {
      await admin.from('profiles').delete().eq('user_id', userId);
      await admin.auth.admin.deleteUser(userId);
    };

    const { error: profileError } = await admin.from('profiles').insert({
      user_id: userId,
      full_name: input.fullName,
      username: input.username,
      display_name: input.fullName.split(/\s+/)[0] || 'Grutto gebruiker',
    });

    if (profileError) {
      await admin.auth.admin.deleteUser(userId);
      if (profileError.code === '23505') {
        return reply({ error: 'Deze gebruikersnaam is al in gebruik.' }, 409);
      }
      console.error('Signup profile creation failed:', profileError.message);
      return reply({ error: 'Je accountprofiel kon niet worden aangemaakt. Probeer het opnieuw.' }, 500);
    }

    const publicClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: signedIn, error: signInError } = await publicClient.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (signInError || !signedIn.session) {
      console.error('New account could not be signed in:', signInError?.message || 'No session returned');
      await cleanup();
      return reply({ error: 'Je account is aangemaakt, maar direct inloggen is mislukt. Gebruik Wachtwoord vergeten om toegang te herstellen.' }, 500);
    }

    return reply({
      access_token: signedIn.session.access_token,
      refresh_token: signedIn.session.refresh_token,
    }, 201);
  } catch (error) {
    console.error('Unexpected signup error:', error instanceof Error ? error.message : 'unknown error');
    return reply({ error: 'Registratie is onverwacht mislukt. Probeer het opnieuw.' }, 500);
  }
});
