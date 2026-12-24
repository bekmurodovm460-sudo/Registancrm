-- 127: 📦 English Department — 20 MB dan katta (1100 MB gacha) ZIP/RAR arxivlar.
-- Arxivni GitHub Actions runner'i (render.yml → engarc) bot nomidan MTProto orqali yuklab, ochib, fayllarni Telegram'ga
-- yuklaydi (file_id) — saralash va saqlash edu-bot'da. Bazada faqat reja va file_id'lar; fayllar repoga yozilmaydi.
alter table public.crm_eng_zip add column if not exists src_msg_id bigint;
alter table public.crm_eng_zip add column if not exists via text;
alter table public.crm_eng_zip add column if not exists gh_at timestamptz;

alter table public.crm_eng_zip drop constraint if exists crm_eng_zip_status_check;
alter table public.crm_eng_zip add constraint crm_eng_zip_status_check
  check (status in ('queue', 'fetch', 'scan', 'review', 'saving', 'done', 'cancel', 'err'));

create index if not exists crm_eng_zip_queue on public.crm_eng_zip (created_at) where status in ('queue', 'fetch');
