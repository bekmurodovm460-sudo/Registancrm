-- 🎓 Bitiruvchi buyurtmalari (Markaz boti): ustoz guruh → o'quvchi → imtihon ruxsatnomasi → barcha menejerlarga so'rov.
-- Google Sheet o'rniga ichki jadval: fayl Telegram'da (file_id), holat va kim ko'rgani shu yerda.
create table if not exists public.crm_grad_requests (
  id bigserial primary key,
  teacher_tg bigint, teacher_name text, employee_id text,
  branch_id text, branch_name text,
  group_id text, group_name text, course text, level text,
  student_id text, student_name text,
  file_id text, file_unique_id text, file_kind text, file_name text, mime text,
  note text,
  extra jsonb not null default '{}',
  status text not null default 'new' check (status in ('new', 'accepted', 'graduated', 'rejected')),
  reject_reason text,
  handled_by_tg bigint, handled_by_name text,
  accepted_at timestamptz, graduated_at timestamptz, rejected_at timestamptz,
  form_status int, form_ok boolean,
  source text not null default 'bot' check (source in ('bot', 'sheet')),
  msg_refs jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index if not exists crm_grad_requests_created on public.crm_grad_requests (created_at desc);
create index if not exists crm_grad_requests_status on public.crm_grad_requests (status);
create index if not exists crm_grad_requests_teacher on public.crm_grad_requests (teacher_tg);
-- bitta o'quvchi bitta guruhdan ikki marta yuborilmasin (rad etilgani bundan mustasno)
create unique index if not exists crm_grad_requests_once on public.crm_grad_requests (student_id, group_id)
  where status <> 'rejected' and source = 'bot';
alter table public.crm_grad_requests enable row level security;

-- 📈 Daraja ko'tarish (ingliz tili): natija fayllari → kitob/sertifikat so'rovi → menejer tasdig'i → jamoaviy rasm → vaucher
create table if not exists public.crm_level_ups (
  id bigserial primary key,
  teacher_tg bigint, teacher_name text, employee_id text,
  branch_id text, branch_name text,
  group_id text, group_name text, course text, sub_course text,
  level_from text, level_to text,
  results_files jsonb not null default '[]',   -- [{file_id, kind, name}]
  participants jsonb not null default '[]',    -- [{id, name, age}]
  winner_id text, winner_name text,
  note text,
  status text not null default 'sent' check (status in ('sent', 'approved', 'rejected', 'photo', 'done')),
  approved_by text, approved_by_tg bigint, approved_at timestamptz, reject_reason text,
  team_photo_id text, photo_at timestamptz,
  voucher_id bigint, voucher_note text,
  book_order_id bigint,
  msg_refs jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index if not exists crm_level_ups_created on public.crm_level_ups (created_at desc);
create index if not exists crm_level_ups_teacher on public.crm_level_ups (teacher_tg);
alter table public.crm_level_ups enable row level security;

-- Vaucherlar: filial (moliyachi o'z filialini ko'radi) va qaysi daraja ko'tarishdan
alter table public.crm_edu_bonus_vouchers add column if not exists branch_id text;
alter table public.crm_edu_bonus_vouchers add column if not exists levelup_id bigint;

-- (109b) Bir nechta fayl/albom: har fayl alohida qator (bir vaqtda kelgan albom rasmlari yo'qolmasin),
-- "Davom etish" bosilganda yig'ib olinadi. Ruxsatnoma bir necha sahifa bo'lishi mumkin — files jsonb.
create table if not exists public.crm_bot_upload_tmp (
  id bigserial primary key,
  chat_id bigint not null,
  scope text not null,
  file_id text not null, file_unique_id text, kind text, name text, mime text,
  created_at timestamptz not null default now()
);
create index if not exists crm_bot_upload_tmp_scope on public.crm_bot_upload_tmp (chat_id, scope, id);
alter table public.crm_bot_upload_tmp enable row level security;
alter table public.crm_grad_requests add column if not exists files jsonb not null default '[]';
