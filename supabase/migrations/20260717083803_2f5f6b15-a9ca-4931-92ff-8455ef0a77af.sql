
-- 1) Fix "0 writers" on published /writers and public book availability display:
--    restore anon EXECUTE on the two read-only public helpers.
GRANT EXECUTE ON FUNCTION public.home_data(uuid, integer, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.book_availability(uuid) TO anon;

-- 2) Duplicate waitlist assignment trigger — drop the older one, keep trg_assign_next_waitlist.
DROP TRIGGER IF EXISTS rentals_assign_waitlist ON public.rentals;

-- 3) Duplicate staff notification on new rental request:
--    log_rental_change already fanouts to staff via _fanout_staff_notify('rental_created',…).
--    Drop the second one so admins/librarians get exactly one notification.
DROP TRIGGER IF EXISTS trg_notify_staff_new_request ON public.rentals;
