DROP TRIGGER IF EXISTS trg_notify_staff_new_request ON public.rentals;
CREATE TRIGGER trg_notify_staff_new_request
AFTER INSERT ON public.rentals
FOR EACH ROW EXECUTE FUNCTION public.notify_staff_new_request();