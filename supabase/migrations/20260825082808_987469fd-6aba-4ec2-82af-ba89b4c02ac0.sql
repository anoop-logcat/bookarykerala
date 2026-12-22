CREATE OR REPLACE FUNCTION public.reading_insights(_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  read_count int;
  reading_count int;
  want_count int;
  fav_genre text;
  streak int := 0;
  d date;
  has_entry boolean;
BEGIN
  IF auth.uid() IS NULL OR (auth.uid() <> _user_id AND NOT public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT count(*) INTO read_count FROM public.reading_diary WHERE user_id=_user_id AND status='read';
  SELECT count(*) INTO reading_count FROM public.reading_diary WHERE user_id=_user_id AND status='reading';
  SELECT count(*) INTO want_count FROM public.reading_diary WHERE user_id=_user_id AND status='want';

  SELECT b.genre INTO fav_genre
    FROM public.reading_diary d2
    JOIN public.books b ON b.id = d2.book_id
   WHERE d2.user_id=_user_id AND d2.status='read' AND b.genre IS NOT NULL
   GROUP BY b.genre
   ORDER BY count(*) DESC
   LIMIT 1;

  d := current_date;
  LOOP
    SELECT EXISTS (SELECT 1 FROM public.reading_diary
                    WHERE user_id=_user_id AND date_trunc('day', updated_at) = d) INTO has_entry;
    EXIT WHEN NOT has_entry;
    streak := streak + 1;
    d := d - 1;
  END LOOP;

  RETURN jsonb_build_object(
    'read', read_count, 'reading', reading_count, 'want', want_count,
    'favorite_genre', fav_genre, 'streak', streak
  );
END;
$function$;