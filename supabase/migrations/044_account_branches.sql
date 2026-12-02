-- Shaxsiy Edutizim akkauntiga biriktirilgan filiallar (moliyachi o'z filiali bilan kiradi; boshqa filial shu akkaunt orqali sinxronlanadi)
alter table public.crm_edu_accounts add column if not exists branches jsonb;
