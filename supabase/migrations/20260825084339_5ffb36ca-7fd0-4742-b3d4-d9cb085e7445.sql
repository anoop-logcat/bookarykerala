CREATE OR REPLACE FUNCTION public.bulk_update_book_availability(p_library_id uuid, p_available_shelf_codes text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL
     OR NOT (
       public.has_role(auth.uid(), 'admin'::public.app_role)
       OR public.has_role_in_library(auth.uid(), 'librarian'::public.app_role, p_library_id)
     ) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  UPDATE public.books
  SET availability = 'out of stock'
  WHERE library_id = p_library_id;

  UPDATE public.books
  SET availability = 'available'
  WHERE library_id = p_library_id
    AND shelf_code = ANY(p_available_shelf_codes);
END;
$function$;