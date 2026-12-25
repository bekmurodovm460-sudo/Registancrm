// Ma'lumot qatlami: Supabase yoki (sozlanmagan bo'lsa) shu brauzerda saqlanadigan demo.
const cfg = window.MZ_CONFIG;
export const DEMO = !cfg.SUPABASE_URL;

async function supa() {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm');
  const sb = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY);
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  return {
    // Supabase bir so'rovda 1000 qator beradi, shuning uchun bo'lib yuklaymiz
    async list(t) {
      const out = [];
      for (let from = 0; ; from += 1000) {
        const q = sb.from(t).select('*').order(t === 'mz_members' ? 'user_id' : t === 'mz_invites' ? 'code' : 'id').range(from, from + 999);
        const rows = ok(await q);
        out.push(...rows);
        if (rows.length < 1000) return out;
      }
    },
    insert: async (t, row) => ok(await sb.from(t).insert(row).select().single()),
    update: async (t, id, row) => { if (!ok(await sb.from(t).update(row).eq('id', id).select()).length) throw new Error('Saqlanmadi: ruxsat yo\'q yoki obuna tugagan'); },
    remove: async (t, id, key = 'id') => { if (!ok(await sb.from(t).delete().eq(key, id).select()).length) throw new Error('O\'chirilmadi: ruxsat yo\'q yoki obuna tugagan'); },
    attendance: async rows => ok(await sb.from('mz_attendance').upsert(rows, { onConflict: 'group_id,student_id,day' })),
    rpc: async (fn, args) => ok(await sb.rpc(fn, args)),
    async me() {
      const user = (await sb.auth.getSession()).data.session?.user;
      if (!user) return null;
      const member = ok(await sb.from('mz_members').select('*').eq('user_id', user.id).maybeSingle());
      const center = member && ok(await sb.from('mz_centers').select('*').eq('id', member.center_id).single());
      const platform = ok(await sb.from('mz_platform_admins').select('user_id')).length > 0;
      return { member, center, platform };
    },
    signIn: async (email, password) => ok(await sb.auth.signInWithPassword({ email, password })),
    async signUp(email, password) {
      const d = ok(await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.href } }));
      if (!d.session) throw new Error('Emailingizga xat yuborildi. Havolani bosib, keyin kiring.');
    },
    signOut: () => sb.auth.signOut()
  };
}

export async function connect() {
  return DEMO ? (await import('./demo.js')).demo() : supa();
}
