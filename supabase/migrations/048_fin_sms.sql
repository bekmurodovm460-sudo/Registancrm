-- Qattiq SMS choralari: 1 darslik pul qolganda va qarzdorlarga kun ora
alter table public.crm_fin_balance_state add column if not exists low_sms_at timestamptz;
alter table public.crm_fin_balance_state add column if not exists debtor_sms_at timestamptz;
