-- One staff alert per new rental (was "New rental" plus "New book request"),
-- and a staff alert when a reader cancels a request or declines a reservation.
-- A cancellation is no longer recorded or announced as a return.
-- Safe to run more than once.

CREATE OR REPLACE FUNCTION public.log_rental_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor_uid uuid := auth.uid();
  actor text := public._actor_name(auth.uid());
  subj text := public._actor_name(COALESCE(NEW.user_id, OLD.user_id));
  bmeta record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT title, library_id INTO bmeta FROM public.books WHERE id = NEW.book_id;
    INSERT INTO public.transaction_log (actor_id, actor_name, subject_user_id, subject_user_name, book_id, book_title, library_id, action, metadata)
    VALUES (actor_uid, actor, NEW.user_id, subj, NEW.book_id, bmeta.title, bmeta.library_id, 'rental_created',
            jsonb_build_object('price_paid', NEW.price_paid, 'due_at', NEW.due_at));
    -- Ordinary requests are announced once by notify_staff_new_request;
    -- only waiting-list reservations, which it skips, are announced here.
    IF NEW.tracking_status = 'reserved' THEN
      PERFORM public._fanout_staff_notify(bmeta.library_id, 'rental_created',
        'New rental: ' || COALESCE(bmeta.title,'book'),
        subj || ' rented "' || COALESCE(bmeta.title,'book') || '".',
        NEW.book_id, '/admin');
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.tracking_status = 'cancelled' AND OLD.tracking_status IS DISTINCT FROM 'cancelled' THEN
      SELECT title, library_id INTO bmeta FROM public.books WHERE id = NEW.book_id;
      INSERT INTO public.transaction_log (actor_id, actor_name, subject_user_id, subject_user_name, book_id, book_title, library_id, action, metadata)
      VALUES (actor_uid, actor, NEW.user_id, subj, NEW.book_id, bmeta.title, bmeta.library_id, 'rental_cancelled',
              jsonb_build_object('from', OLD.tracking_status));
      -- Staff are alerted only when the reader cancelled; a staff member who cancels already knows.
      IF actor_uid IS NOT DISTINCT FROM NEW.user_id THEN
        PERFORM public._fanout_staff_notify(bmeta.library_id, 'rental_cancelled',
          'Request cancelled: ' || COALESCE(bmeta.title,'book'),
          subj || ' cancelled their request for "' || COALESCE(bmeta.title,'book') || '". No hand-over is needed.',
          NEW.book_id, '/admin');
      END IF;
    ELSIF OLD.returned_at IS NULL AND NEW.returned_at IS NOT NULL THEN
      SELECT title, library_id INTO bmeta FROM public.books WHERE id = NEW.book_id;
      INSERT INTO public.transaction_log (actor_id, actor_name, subject_user_id, subject_user_name, book_id, book_title, library_id, action, metadata)
      VALUES (actor_uid, actor, NEW.user_id, subj, NEW.book_id, bmeta.title, bmeta.library_id, 'rental_returned', '{}'::jsonb);
      PERFORM public._fanout_staff_notify(bmeta.library_id, 'rental_returned',
        'Returned: ' || COALESCE(bmeta.title,'book'),
        subj || ' returned "' || COALESCE(bmeta.title,'book') || '".',
        NEW.book_id, '/admin');
    ELSIF OLD.tracking_status IS DISTINCT FROM NEW.tracking_status THEN
      SELECT title, library_id INTO bmeta FROM public.books WHERE id = NEW.book_id;
      INSERT INTO public.transaction_log (actor_id, actor_name, subject_user_id, subject_user_name, book_id, book_title, library_id, action, metadata)
      VALUES (actor_uid, actor, NEW.user_id, subj, NEW.book_id, bmeta.title, bmeta.library_id, 'rental_status',
              jsonb_build_object('from', OLD.tracking_status, 'to', NEW.tracking_status));
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_rental_change() FROM PUBLIC, anon, authenticated;
