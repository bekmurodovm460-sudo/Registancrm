-- 🛡 Test himoyasi: har bir savolga vaqt, ilovadan chiqish, nusxa/qo'yish nazorati
alter table ka_tests add column if not exists q_sec_mcq int default 30;   -- variantli savol uchun soniya (null = cheksiz)
alter table ka_tests add column if not exists q_sec_text int default 90;  -- yozma savol uchun soniya
alter table ka_tests add column if not exists guard boolean default true; -- chiqish/nusxa nazorati yoqilgan

alter table ka_attempts add column if not exists q_at timestamptz;            -- joriy savol ko'rsatilgan vaqt
alter table ka_attempts add column if not exists flags jsonb default '{}'::jsonb; -- {leaves, leave_ms, pastes, copies, late, fast, typed[], times[], penal[]}
alter table ka_attempts add column if not exists suspicious int default 0;    -- shubha darajasi (0-100), ustoz uchun
