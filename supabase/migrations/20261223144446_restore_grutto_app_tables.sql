-- Grutto application schema: tables and Drizzle metadata.
SET search_path = public, extensions;
CREATE SCHEMA IF NOT EXISTS drizzle;
CREATE SEQUENCE drizzle.__drizzle_migrations_id_seq AS integer START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1;
CREATE TABLE drizzle.__drizzle_migrations (id integer NOT NULL, hash text NOT NULL, created_at bigint);

CREATE TABLE public.calendar_connections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    provider text NOT NULL,
    ics_url text NOT NULL,
    display_name text,
    connected_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.calendar_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    start_time timestamp with time zone NOT NULL,
    end_time timestamp with time zone NOT NULL,
    all_day boolean DEFAULT false,
    location text,
    color text DEFAULT '#10B981'::text NOT NULL,
    event_type text DEFAULT 'anders'::text NOT NULL,
    repeat_type text,
    reminder_minutes integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.event_invitations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id uuid NOT NULL,
    inviter_id uuid NOT NULL,
    invitee_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    responded_at timestamp with time zone
);
CREATE TABLE public.exam_domains (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    level text NOT NULL,
    subject text NOT NULL,
    code text NOT NULL,
    title text NOT NULL,
    parent_code text,
    ce boolean DEFAULT true NOT NULL,
    syllabus_year integer NOT NULL,
    source_name text NOT NULL,
    source_url text NOT NULL,
    keywords text[] DEFAULT '{}'::text[] NOT NULL,
    CONSTRAINT exam_domains_level_check CHECK ((level = ANY (ARRAY['HAVO'::text, 'VWO'::text])))
);
CREATE TABLE public.exam_goals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    level text NOT NULL,
    subject text NOT NULL,
    topic text NOT NULL,
    section text,
    is_exam_topic boolean DEFAULT true NOT NULL,
    target_percentage integer DEFAULT 80 NOT NULL,
    target_date date,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT exam_goals_level_check CHECK ((level = ANY (ARRAY['HAVO'::text, 'VWO'::text]))),
    CONSTRAINT exam_goals_target_percentage_check CHECK (((target_percentage >= 0) AND (target_percentage <= 100)))
);
CREATE TABLE public.exam_profiles (
    user_id uuid NOT NULL,
    level text NOT NULL,
    exam_year integer DEFAULT 2027 NOT NULL,
    selected_subjects text[] DEFAULT '{}'::text[] NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT exam_profiles_exam_year_check CHECK (((exam_year >= 2026) AND (exam_year <= 2035))),
    CONSTRAINT exam_profiles_level_check CHECK ((level = ANY (ARRAY['HAVO'::text, 'VWO'::text])))
);
CREATE TABLE public.exam_progress (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    level text NOT NULL,
    subject text NOT NULL,
    domain_code text NOT NULL,
    domain_title text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    scored_attempts integer DEFAULT 0 NOT NULL,
    earned_points numeric DEFAULT 0 NOT NULL,
    total_points numeric DEFAULT 0 NOT NULL,
    last_practiced_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT exam_progress_level_check CHECK ((level = ANY (ARRAY['HAVO'::text, 'VWO'::text])))
);
CREATE TABLE public.exam_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    level text NOT NULL,
    subject text NOT NULL,
    title text NOT NULL,
    mode text DEFAULT 'practice'::text NOT NULL,
    topic_code text,
    topic_title text,
    source_name text,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    answers jsonb DEFAULT '{}'::jsonb NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    earned_points numeric,
    total_points numeric,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT exam_sessions_level_check CHECK ((level = ANY (ARRAY['HAVO'::text, 'VWO'::text]))),
    CONSTRAINT exam_sessions_mode_check CHECK ((mode = ANY (ARRAY['practice'::text, 'mixed'::text, 'full'::text]))),
    CONSTRAINT exam_sessions_status_check CHECK ((status = ANY (ARRAY['active'::text, 'completed'::text, 'abandoned'::text])))
);
CREATE TABLE public.exam_topics (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    level text NOT NULL,
    subject text NOT NULL,
    topic text NOT NULL,
    section text,
    source_name text NOT NULL,
    source_url text NOT NULL,
    source_page_url text,
    kind text DEFAULT 'topic'::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT exam_topics_level_check CHECK ((level = ANY (ARRAY['HAVO'::text, 'VWO'::text])))
);
CREATE TABLE public.file_shares (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    file_id uuid NOT NULL,
    shared_with_user_id uuid NOT NULL,
    shared_by_user_id uuid NOT NULL,
    shared_date timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    filename text NOT NULL,
    file_type text NOT NULL,
    file_size bigint NOT NULL,
    storage_url text NOT NULL,
    owner_id uuid NOT NULL,
    folder_id uuid,
    is_favorite boolean DEFAULT false,
    upload_date timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);
CREATE TABLE public.folders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    color text DEFAULT '#6BC497'::text NOT NULL,
    owner_id uuid NOT NULL,
    parent_folder_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);
CREATE TABLE public.follow_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    requester_id uuid NOT NULL,
    target_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT follow_requests_distinct_users CHECK ((requester_id <> target_id)),
    CONSTRAINT follow_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'declined'::text])))
);
CREATE TABLE public.follows (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    follower_id uuid NOT NULL,
    following_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.google_calendar_connections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    google_email text,
    google_name text,
    access_token text,
    refresh_token text,
    token_expiry timestamp with time zone,
    connected_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.group_admin_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    requester_id uuid NOT NULL,
    target_admin_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    responded_at timestamp with time zone
);
CREATE TABLE public.group_admins (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.group_first_visits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    group_id uuid NOT NULL,
    visited_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.group_materials (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    uploaded_by uuid NOT NULL,
    filename text NOT NULL,
    file_type text NOT NULL,
    file_size bigint NOT NULL,
    storage_url text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.group_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    user_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    invited_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    responded_at timestamp with time zone,
    request_type text DEFAULT 'invite'::text
);
CREATE TABLE public.group_message_comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    message_id uuid NOT NULL,
    user_id uuid NOT NULL,
    content text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.group_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    sender_id uuid NOT NULL,
    content text,
    file_id uuid,
    task_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    image_url text,
    file_url text,
    file_name text,
    video_url text,
    is_pinned boolean DEFAULT false,
    study_set_id uuid
);
CREATE TABLE public.group_stories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    user_id uuid NOT NULL,
    image_url text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.lesson_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    lesson_id uuid NOT NULL,
    item_type text NOT NULL,
    title text NOT NULL,
    content text,
    youtube_url text,
    file_id uuid,
    storage_url text,
    sort_order integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT lesson_items_item_type_check CHECK ((item_type = ANY (ARRAY['file'::text, 'youtube'::text, 'note'::text])))
);
CREATE TABLE public.lessons (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.login_rate_limits (
    key text NOT NULL,
    window_started_at timestamp with time zone DEFAULT now() NOT NULL,
    attempts integer DEFAULT 1 NOT NULL
);
CREATE TABLE public.magister_connections (
    user_id uuid NOT NULL,
    refresh_token text,
    selected_year_ids bigint[] DEFAULT '{}'::bigint[] NOT NULL,
    last_synced_at timestamp with time zone,
    connected_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    courses text[] DEFAULT '{}'::text[] NOT NULL
);
CREATE TABLE public.magister_years (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    year_id bigint NOT NULL,
    label text NOT NULL,
    begin_date text,
    end_date text,
    grades jsonb DEFAULT '[]'::jsonb NOT NULL,
    course_averages jsonb DEFAULT '[]'::jsonb NOT NULL,
    attendance jsonb DEFAULT '{}'::jsonb NOT NULL,
    synced_at timestamp with time zone DEFAULT now() NOT NULL,
    courses jsonb DEFAULT '[]'::jsonb NOT NULL
);
CREATE TABLE public.notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text DEFAULT ''::text NOT NULL,
    content text DEFAULT ''::text NOT NULL,
    is_pinned boolean DEFAULT false NOT NULL,
    folder_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    recipient_id uuid NOT NULL,
    sender_id uuid NOT NULL,
    type text NOT NULL,
    message text NOT NULL,
    file_id uuid,
    read_status boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    group_id uuid,
    group_message_id uuid
);
CREATE TABLE public.poll_options (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    poll_id uuid NOT NULL,
    option_text text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);
CREATE TABLE public.poll_votes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    poll_id uuid NOT NULL,
    option_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.polls (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    created_by uuid NOT NULL,
    question text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.post_reactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    message_id uuid NOT NULL,
    user_id uuid NOT NULL,
    emoji text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    full_name text NOT NULL,
    username text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    display_name text,
    avatar_url text,
    study_goal_minutes integer DEFAULT 120 NOT NULL,
    bio text,
    banner_url text,
    grutto_plus boolean DEFAULT false NOT NULL,
    is_private boolean DEFAULT true NOT NULL,
    sidebar_hidden_items text[] DEFAULT ARRAY[]::text[] NOT NULL
);
CREATE TABLE public.publication_comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    publication_id uuid NOT NULL,
    user_id uuid NOT NULL,
    content text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.publications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    content text,
    image_url text,
    file_url text,
    file_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    video_url text
);
CREATE TABLE public.scholar_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    thread_id uuid NOT NULL,
    role text NOT NULL,
    parts jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.scholar_threads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text DEFAULT 'Nieuw gesprek'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.spotify_connections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    spotify_token text,
    spotify_refresh_token text,
    spotify_user_id text,
    spotify_display_name text,
    spotify_email text,
    connected_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.starred_sources (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    link text NOT NULL,
    venue text,
    authors text[],
    published_date date,
    source text DEFAULT 'scholar'::text NOT NULL,
    citation text,
    favicon text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.story_views (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    story_id uuid NOT NULL,
    user_id uuid NOT NULL,
    viewed_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.study_cards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    set_id uuid NOT NULL,
    term text NOT NULL,
    definition text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.study_groups (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    owner_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    avatar_url text,
    banner_url text,
    bio text,
    is_public boolean DEFAULT false
);
CREATE TABLE public.study_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    ended_at timestamp with time zone,
    duration_minutes integer,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    subject_id uuid,
    subject_name text,
    is_paused boolean DEFAULT false NOT NULL,
    elapsed_seconds integer DEFAULT 0 NOT NULL,
    last_resumed_at timestamp with time zone,
    is_pomodoro boolean DEFAULT false NOT NULL
);
CREATE TABLE public.study_set_group_share_members (
    group_share_id uuid NOT NULL,
    user_id uuid NOT NULL,
    can_edit boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.study_set_group_shares (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    set_id uuid NOT NULL,
    group_id uuid NOT NULL,
    shared_by_user_id uuid NOT NULL,
    shared_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.study_set_library (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    set_id uuid NOT NULL,
    subject_id uuid,
    last_studied timestamp with time zone,
    added_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.study_set_shares (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    set_id uuid NOT NULL,
    shared_by_user_id uuid NOT NULL,
    shared_with_user_id uuid NOT NULL,
    shared_at timestamp with time zone DEFAULT now() NOT NULL,
    share_mode text DEFAULT 'live'::text NOT NULL,
    snapshot jsonb,
    can_edit boolean DEFAULT true NOT NULL,
    CONSTRAINT study_set_shares_distinct_users CHECK ((shared_by_user_id <> shared_with_user_id)),
    CONSTRAINT study_set_shares_share_mode_check CHECK ((((share_mode = 'live'::text) AND (snapshot IS NULL)) OR ((share_mode = 'copy'::text) AND (snapshot IS NOT NULL))))
);
CREATE TABLE public.study_sets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    title text NOT NULL,
    description text DEFAULT ''::text,
    emoji text DEFAULT '📚'::text,
    color text DEFAULT 'indigo'::text,
    subject_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public.subjects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    emoji text DEFAULT '📚'::text,
    color text DEFAULT '#4CAF50'::text,
    sort_order integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source text DEFAULT 'manual'::text NOT NULL,
    CONSTRAINT subjects_source_check CHECK ((source = ANY (ARRAY['manual'::text, 'magister'::text, 'legacy_timer'::text])))
);
CREATE TABLE public.tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    due_date date NOT NULL,
    completed boolean DEFAULT false NOT NULL,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    priority text DEFAULT 'regular'::text NOT NULL,
    due_time time without time zone,
    add_to_calendar boolean DEFAULT false,
    repeat_type text,
    repeat_interval integer DEFAULT 1,
    repeat_end_date date
);
ALTER SEQUENCE drizzle.__drizzle_migrations_id_seq OWNED BY drizzle.__drizzle_migrations.id;
ALTER TABLE ONLY drizzle.__drizzle_migrations ALTER COLUMN id SET DEFAULT nextval('drizzle.__drizzle_migrations_id_seq'::regclass);
