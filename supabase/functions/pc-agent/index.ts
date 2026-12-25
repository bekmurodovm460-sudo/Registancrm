// 🖥 Kompyuter agenti uchun API (JWT'siz deploy qilinadi: --no-verify-jwt)
//   enroll {code,name,os,user}            → {id,token}   (bir martalik kod bilan)
//   poll   {id,token,user}                → {commands:[{id,kind,payload}]}
//   report {id,token,command,ok,result}   → {ok:true}
//   log    {id,token,user,events:[{kind,title,detail,at}]} → {ok:true}
import { admin, json, sha256Hex } from '../_shared/common.ts';

const TTL_MS = 2 * 60_000; // eskirgan buyruq bajarilmaydi (kompyuter keyin yoqilsa o'chib qolmasin)
const str = (v: unknown, n: number) => String(v ?? '').slice(0, n);

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST' }, 405);
  const b = await req.json().catch(() => null);
  if (!b) return json({ error: 'json' }, 400);

  if (b.action === 'enroll') {
    const hash = await sha256Hex(str(b.code, 32).trim().toUpperCase());
    // delete + select: kod faqat bir marta ishlaydi
    const { data: used } = await admin.from('crm_pc_codes').delete().eq('code_hash', hash).gt('expires_at', new Date().toISOString()).select();
    if (!used?.length) return json({ error: 'Kod noto‘g‘ri yoki eskirgan' }, 403);
    const token = crypto.randomUUID() + crypto.randomUUID();
    const { data, error } = await admin.from('crm_pcs')
      .insert({ name: str(b.name, 80) || 'PC', os: str(b.os, 120), user_name: str(b.user, 80), token_hash: await sha256Hex(token) })
      .select('id').single();
    if (error) return json({ error: 'server' }, 500);
    return json({ id: data.id, token });
  }

  const { data: pc } = await admin.from('crm_pcs').select('id, token_hash').eq('id', str(b.id, 36)).maybeSingle();
  if (!pc || pc.token_hash !== await sha256Hex(str(b.token, 100))) return json({ error: 'auth' }, 401);

  if (b.action === 'poll') {
    await admin.from('crm_pcs').update({ last_seen: new Date().toISOString(), user_name: str(b.user, 80) }).eq('id', pc.id);
    const cutoff = new Date(Date.now() - TTL_MS).toISOString();
    await admin.from('crm_pc_commands').update({ status: 'expired' }).eq('pc_id', pc.id).eq('status', 'new').lt('created_at', cutoff);
    const { data } = await admin.from('crm_pc_commands').update({ status: 'sent' })
      .eq('pc_id', pc.id).eq('status', 'new').select('id, kind, payload');
    return json({ commands: (data || []).sort((x, y) => x.id - y.id) });
  }

  if (b.action === 'report') {
    await admin.from('crm_pc_commands')
      .update({ status: b.ok ? 'done' : 'failed', result: str(b.result, 300), done_at: new Date().toISOString() })
      .eq('id', Number(b.command) || 0).eq('pc_id', pc.id).eq('status', 'sent');
    return json({ ok: true });
  }
  if (b.action === 'log') {
    const rows = (Array.isArray(b.events) ? b.events : []).slice(0, 100)
      .filter((e: any) => ['site', 'app', 'download'].includes(e?.kind))
      .map((e: any) => ({
        pc_id: pc.id, user_name: str(b.user, 80), kind: e.kind, title: str(e.title, 300), detail: str(e.detail, 500),
        at: new Date(Date.parse(e.at) || Date.now()).toISOString()
      }));
    // xato bo'lsa agent keyinroq qayta yuboradi
    if (rows.length && (await admin.from('crm_pc_events').insert(rows)).error) return json({ error: 'server' }, 500);
    await admin.from('crm_pc_events').delete().lt('at', new Date(Date.now() - 30 * 86400_000).toISOString());
    return json({ ok: true });
  }
  return json({ error: 'action' }, 400);
});
