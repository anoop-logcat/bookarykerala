
CREATE OR REPLACE FUNCTION public.request_return(_rental_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE r public.rentals%ROWTYPE; bmeta record; requester text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO r FROM public.rentals WHERE id = _rental_id;
  IF r.id IS NULL OR r.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Rental not found';
  END IF;
  IF r.returned_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Already returned');
  END IF;
  SELECT title, library_id INTO bmeta FROM public.books WHERE id = r.book_id;
  requester := public._actor_name(auth.uid());
  PERFORM public._fanout_staff_notify(
    bmeta.library_id,
    'return_requested',
    'Return requested: ' || COALESCE(bmeta.title,'book'),
    requester || ' is ready to return "' || COALESCE(bmeta.title,'book') || '". Arrange pickup and mark it returned.',
    r.book_id,
    '/admin'
  );
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.request_return(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_return(uuid) TO authenticated;
