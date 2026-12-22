
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS is_popular boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_books_is_popular ON public.books(is_popular) WHERE is_popular = true;

UPDATE public.books
SET rating = 4.5, is_popular = true
WHERE shelf_code IN ('4505','4549','4556','4560','4570','4582','4584','4586','4589','4593','4594','4596','4602','4605','4615','4616','4618','4434','4460','4468','4469','4471','4472','4481','4499','4426','4407','4408','4409','4411','4358','4385','4386','4387','4133','4134','4265','4270','4066','4072','4074','4075','4076','4077','4078','4079','4080','4081','4082','4085');
