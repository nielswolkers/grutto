-- Repair and harden study-group post notifications.
-- This is intentionally safe to run more than once in Lovable's SQL editor.

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS group_id uuid
    REFERENCES public.study_groups(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS group_message_id uuid
    REFERENCES public.group_messages(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS notifications_group_message_idx
  ON public.notifications (group_message_id)
  WHERE group_message_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS notifications_group_post_recipient_unique
  ON public.notifications (recipient_id, group_message_id)
  WHERE group_message_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.notify_study_group_post()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_group_name text;
BEGIN
  SELECT sg.name
    INTO v_group_name
  FROM public.study_groups sg
  WHERE sg.id = NEW.group_id;

  INSERT INTO public.notifications (
    recipient_id,
    sender_id,
    type,
    message,
    group_id,
    group_message_id
  )
  SELECT
    recipients.user_id,
    NEW.sender_id,
    'group_post',
    'heeft een nieuw bericht geplaatst in "' || COALESCE(v_group_name, 'je studiegroep') || '".',
    NEW.group_id,
    NEW.id
  FROM (
    SELECT sg.owner_id AS user_id
    FROM public.study_groups sg
    WHERE sg.id = NEW.group_id

    UNION

    SELECT gm.user_id
    FROM public.group_members gm
    WHERE gm.group_id = NEW.group_id
      AND gm.status = 'accepted'

    UNION

    SELECT ga.user_id
    FROM public.group_admins ga
    WHERE ga.group_id = NEW.group_id
  ) AS recipients
  WHERE recipients.user_id IS NOT NULL
    AND recipients.user_id <> NEW.sender_id
  ON CONFLICT (recipient_id, group_message_id)
    WHERE group_message_id IS NOT NULL
    DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_study_group_post() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.notify_study_group_post() TO authenticated;

DROP TRIGGER IF EXISTS notify_study_group_post ON public.group_messages;
CREATE TRIGGER notify_study_group_post
AFTER INSERT ON public.group_messages
FOR EACH ROW
EXECUTE FUNCTION public.notify_study_group_post();

-- Make INSERT notifications available immediately to the live notification UI.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'notifications'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
