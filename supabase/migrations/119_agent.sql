-- 119 · 🤖 Maqsud agenti: guruhdagi vazifa → Claude reja → egasi ✅ → Edutizim'da egasining shaxsiy akkauntidan bajarish.
-- Belgilar/rejalar faqat shu jadvalda; Edutizim'ga yozish edutizim-sync orqali (requirePersonal).

create table if not exists public.crm_agent_tasks (
  id bigserial primary key,
  source text not null default 'group' check (source in ('group', 'private', 'daily')),
  chat_id bigint,
  message_id bigint,
  ack_msg_id bigint,
  ask_msg_id bigint,
  from_tg bigint,
  from_name text,
  text text,
  status text not null default 'planning' check (status in ('planning', 'clarify', 'proposed', 'running', 'done', 'partial', 'rejected', 'failed', 'expired')),
  plan jsonb not null default '[]'::jsonb,
  summary text,
  question text,
  result jsonb,
  owner_note text,
  history jsonb not null default '[]'::jsonb,
  usage jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  decided_at timestamptz,
  done_at timestamptz
);
create index if not exists crm_agent_tasks_status_idx on public.crm_agent_tasks (status, created_at desc);
create index if not exists crm_agent_tasks_ask_idx on public.crm_agent_tasks (chat_id, ask_msg_id) where ask_msg_id is not null;
alter table public.crm_agent_tasks enable row level security;

-- Sozlamalar: egasi /agent buyrug'i bilan o'zini ulaydi
insert into public.crm_settings (key, value)
values ('agentCfg', '{"aliases": ["maqsud", "мақсуд", "максуд"], "daily": true, "maxPerDay": 40, "phase2": false}'::jsonb)
on conflict (key) do nothing;

-- Narx qoidasidan istisnolar (egasi ruxsat bergan chegirmalar)
insert into public.crm_settings (key, value)
values ('agentPriceExceptions', '[{"name": "Elif Hasanova", "price": 30000, "note": "kichkintoy, ruxsat berilgan chegirma"}]'::jsonb)
on conflict (key) do nothing;
