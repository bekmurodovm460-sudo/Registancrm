-- Har bir kitobga qo'shimcha PDF: ❓ Savol-javob va 📝 Test (bosma variant)
alter table public.ka_books add column if not exists qa_path text;          -- Storage (ka-books)
alter table public.ka_books add column if not exists qa_file_id text;       -- Telegram file_id
alter table public.ka_books add column if not exists testpdf_path text;
alter table public.ka_books add column if not exists testpdf_file_id text;
