-- Qo'riqchi (bot webhook'ini tekshirish) va eslatmalar: har 2 daqiqada
select cron.unschedule('ka-cron') where exists (select 1 from cron.job where jobname = 'ka-cron');
select cron.schedule('ka-cron', '*/2 * * * *', $$select public.ka_run_cron()$$);
