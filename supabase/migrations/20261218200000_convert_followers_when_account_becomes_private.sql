-- When a public account becomes private, convert one-way followers into
-- requests instead of silently preserving access to its private content.
CREATE OR REPLACE FUNCTION public.convert_one_way_followers_to_requests()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.is_private = false AND NEW.is_private = true THEN
    INSERT INTO public.follow_requests (requester_id, target_id, status, created_at)
    SELECT f.follower_id, NEW.user_id, 'pending', now()
    FROM public.follows f
    -- Ignore legacy follow rows for accounts that no longer exist.
    JOIN auth.users requester_account ON requester_account.id = f.follower_id
    WHERE f.following_id = NEW.user_id
      AND NOT EXISTS (
        SELECT 1 FROM public.follows reciprocal
        WHERE reciprocal.follower_id = NEW.user_id
          AND reciprocal.following_id = f.follower_id
      )
    ON CONFLICT (requester_id, target_id)
    DO UPDATE SET status = 'pending', created_at = now();

    INSERT INTO public.notifications (recipient_id, sender_id, type, message, created_at, read_status)
    SELECT fr.target_id, fr.requester_id, 'follow_request',
           'heeft je een volgverzoek gestuurd', now(), false
    FROM public.follow_requests fr
    WHERE fr.target_id = NEW.user_id
      AND fr.status = 'pending'
      AND NOT EXISTS (
        SELECT 1 FROM public.notifications n
        WHERE n.recipient_id = fr.target_id
          AND n.sender_id = fr.requester_id
          AND n.type = 'follow_request'
      );

    DELETE FROM public.follows f
    WHERE f.following_id = NEW.user_id
      AND NOT EXISTS (
        SELECT 1 FROM public.follows reciprocal
        WHERE reciprocal.follower_id = NEW.user_id
          AND reciprocal.following_id = f.follower_id
      );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.convert_one_way_followers_to_requests() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS convert_one_way_followers_when_private ON public.profiles;
CREATE TRIGGER convert_one_way_followers_when_private
AFTER UPDATE OF is_private ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.convert_one_way_followers_to_requests();
