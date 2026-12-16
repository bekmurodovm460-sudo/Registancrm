// Messenger: ilovadagi ustoz ↔ Telegramdagi kitobxon (shaxsiy suhbat) va guruh chatidagi qo'ng'iroq
import { admin, botToken, esc, meetButton, send, SUPABASE_URL, tg } from './common.ts';

export const DM_REPLY_BTN = { text: '✍️ Javob yozish', callback_data: 'dmr' };

/** Ilovadan yozilgan shaxsiy xabarni kitobxonga bot orqali yetkazadi; tg_msg_id va delivered ni yozib qo'yadi */
export async function deliverDm(msg: any, staffName: string) {
  const { data: m } = await admin.from('ka_members').select('chat_id,status').eq('id', msg.dm_member_id).maybeSingle();
  if (!m?.chat_id || m.status === 'blocked') {
    await admin.from('ka_messages').update({ delivered: false }).eq('id', msg.id);
    return { ok: false, error: 'Kitobxon botni ishga tushirmagan — xabar faqat ilovada saqlandi' };
  }
  // Javob qilingan xabar kitobxonning Telegram xabari bo'lsa — o'sha xabarga "reply" qilib yuboramiz
  let replyParams: Record<string, unknown> = {};
  if (msg.reply_to) {
    const { data: rp } = await admin.from('ka_messages').select('tg_msg_id').eq('id', msg.reply_to).maybeSingle();
    if (rp?.tg_msg_id) replyParams = { reply_parameters: { message_id: rp.tg_msg_id, allow_sending_without_reply: true } };
  }
  const head = `💬 <b>${esc(staffName)}</b>`;
  const caption = msg.text ? `${head}\n${esc(msg.text)}` : head;
  let kb: any = { inline_keyboard: [[DM_REPLY_BTN]] };
  let r: any;
  if (msg.kind === 'call' && msg.meeting_id) {
    const { data: mt } = await admin.from('ka_meetings').select('id,room').eq('id', msg.meeting_id).maybeSingle();
    if (mt) kb = { inline_keyboard: [[await meetButton('📹 Qo‘shilish', mt.id, mt.room)], [DM_REPLY_BTN]] };
    r = await send(m.chat_id, `📹 <b>${esc(staffName)}</b> sizga video qo‘ng‘iroq qilmoqda`, { reply_markup: kb, ...replyParams });
  } else if (msg.kind === 'image') {
    r = await tg('sendPhoto', { chat_id: m.chat_id, photo: msg.file_url, caption, parse_mode: 'HTML', reply_markup: kb, ...replyParams });
  } else if (msg.kind === 'voice') {
    r = await tg('sendVoice', { chat_id: m.chat_id, voice: msg.file_url, caption, parse_mode: 'HTML', reply_markup: kb, ...replyParams });
    if (!r.ok) r = await tg('sendDocument', { chat_id: m.chat_id, document: msg.file_url, caption: caption + '\n🎙 ovozli xabar', parse_mode: 'HTML', reply_markup: kb, ...replyParams });
  } else if (msg.kind === 'file') {
    r = await tg('sendDocument', { chat_id: m.chat_id, document: msg.file_url, caption, parse_mode: 'HTML', reply_markup: kb, ...replyParams });
  } else {
    r = await send(m.chat_id, caption, { reply_markup: kb, ...replyParams });
  }
  await admin.from('ka_messages').update({ delivered: !!r?.ok, tg_msg_id: r?.result?.message_id ?? null }).eq('id', msg.id);
  return r?.ok ? { ok: true } : { ok: false, error: 'Telegram xabarni qabul qilmadi: ' + (r?.description || 'nomaʼlum xato') };
}

/** Telegram faylini yuklab, ka-chat bucketiga joylaydi (bot tokeni tashqariga chiqmaydi) */
async function storeTgFile(fileId: string, folder: string, fallbackExt: string, mime: string) {
  const f = await tg('getFile', { file_id: fileId });
  if (!f.ok || !f.result?.file_path) return null;
  const res = await fetch(`https://api.telegram.org/file/bot${await botToken()}/${f.result.file_path}`);
  if (!res.ok) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  const ext = (String(f.result.file_path).split('.').pop() || fallbackExt).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || fallbackExt;
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await admin.storage.from('ka-chat').upload(path, bytes, { contentType: mime, upsert: false });
  if (error) return null;
  return { url: `${SUPABASE_URL}/storage/v1/object/public/ka-chat/${path}`, size: bytes.length };
}

/** Kitobxonning botga yozgan xabari (matn, rasm, ovoz, fayl) → ilovadagi shaxsiy suhbat */
export async function dmIncoming(chatId: number, member: any, m: any, quiet: boolean) {
  const row: Record<string, unknown> = {
    dm_member_id: member.id, member_id: member.id, author_name: member.full_name || 'Kitobxon',
    text: String(m.text || m.caption || '').slice(0, 4000), kind: 'text', tg_msg_id: m.message_id, delivered: true
  };
  const folder = `dm/${member.id}`;
  let file: { url: string; size: number } | null = null;
  if (m.photo?.length) {
    file = await storeTgFile(m.photo[m.photo.length - 1].file_id, folder, 'jpg', 'image/jpeg');
    row.kind = 'image';
  } else if (m.voice) {
    file = await storeTgFile(m.voice.file_id, folder, 'ogg', m.voice.mime_type || 'audio/ogg');
    row.kind = 'voice'; row.duration_sec = m.voice.duration || null;
  } else if (m.audio || m.document || m.video || m.video_note) {
    const d = m.audio || m.document || m.video || m.video_note;
    if ((d.file_size || 0) > 20 * 1024 * 1024) return void send(chatId, '⚠️ Fayl juda katta (20 MB dan oshmasin).');
    file = await storeTgFile(d.file_id, folder, 'bin', d.mime_type || 'application/octet-stream');
    row.kind = 'file'; row.file_name = d.file_name || (m.video_note ? 'video-xabar.mp4' : m.video ? 'video.mp4' : 'fayl');
  } else if (!row.text) {
    return void send(chatId, 'Matn, rasm, fayl yoki ovozli xabar yuboring.');
  }
  if (row.kind !== 'text') {
    if (!file) return void send(chatId, '⚠️ Faylni qabul qilib bo‘lmadi, qayta yuboring.');
    row.file_url = file.url; row.file_size = file.size;
  }
  if (m.reply_to_message?.message_id) {
    const { data: rp } = await admin.from('ka_messages').select('id').eq('dm_member_id', member.id).eq('tg_msg_id', m.reply_to_message.message_id).maybeSingle();
    if (rp) row.reply_to = rp.id;
  }
  const { error } = await admin.from('ka_messages').insert(row);
  if (error) return void send(chatId, '⚠️ Xabar saqlanmadi, birozdan so‘ng qayta urinib ko‘ring.');
  await tg('setMessageReaction', { chat_id: chatId, message_id: m.message_id, reaction: [{ type: 'emoji', emoji: '👍' }] }).catch(() => null);
  if (!quiet) await send(chatId, '✅ Xabaringiz ustozga yetkazildi. Javob shu yerga keladi.\n\nYana yozishingiz mumkin — matn, rasm yoki ovozli xabar.');
}

/** Kitobxonning xabari ilovadagi shaxsiy xabarga javobmi? (Telegramda "Reply" qilingan) */
export async function isDmReply(memberId: number, tgMsgId: number) {
  const { data } = await admin.from('ka_messages').select('id').eq('dm_member_id', memberId).eq('tg_msg_id', tgMsgId).limit(1).maybeSingle();
  return !!data;
}
