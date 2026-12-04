// 📞 Registan avto-qo'ng'iroq — VoxEngine ssenariysi (Voximplant bulutida ishlaydi)
// script_custom_data: {"id":123,"to":"998901234567","from":"998...","audio":"https://.../x.mp3","bye":{"1":url,"2":url,"3":url},"cb":"https://.../functions/v1/autocall","sig":"..."}
// Oqim: qo'ng'iroq → ovozli xabar (+ menyu) → tugma kutiladi (1/2/3, 9 = qayta) → natija CRM'ga yuboriladi.

var data = {};
var call = null;
var sent = false;
var plays = 0;
var startedAt = 0;
var waitTimer = null;
var phase = 'msg'; // msg | bye
var tone = null;
var lastPlayAt = 0;

function report(status, dtmf, note, keepCall) {
  if (sent) return;
  sent = true;
  var body = JSON.stringify({
    action: 'result', id: data.id, sig: data.sig, status: status, dtmf: dtmf || null,
    duration: startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0, note: note || null
  });
  Net.httpRequestAsync(data.cb, { method: 'POST', headers: ['Content-Type: application/json'], postData: body, timeout: 20 })
    .then(function () { if (!keepCall) VoxEngine.terminate(); })
    .catch(function () { if (!keepCall) VoxEngine.terminate(); });
}

function playMessage() {
  plays++;
  if (waitTimer) { clearTimeout(waitTimer); waitTimer = null; }
  lastPlayAt = Date.now();
  call.startPlayback(data.audio, { loop: false });
}

VoxEngine.addEventListener(AppEvents.Started, function () {
  try { data = JSON.parse(VoxEngine.customData() || '{}'); } catch (e) { data = {}; }
  if (!data.to || !data.audio || !data.cb) { VoxEngine.terminate(); return; }
  call = VoxEngine.callPSTN(data.to, data.from);

  call.addEventListener(CallEvents.Connected, function () {
    startedAt = Date.now();
    call.handleTones(true);
    playMessage();
  });

  call.addEventListener(CallEvents.PlaybackFinished, function () {
    if (Date.now() - lastPlayAt < 400) return; // almashtirilgan (to'xtatilgan) ovozning tugashi
    if (phase === 'bye') { call.hangup(); return; }
    // Tugma uchun 8 soniya kutamiz; bosilmasa — bir marta qayta o'qiladi, keyin tugatiladi
    waitTimer = setTimeout(function () {
      if (plays < 2) playMessage();
      else { call.hangup(); report('answered', null, 'tugma bosilmadi'); }
    }, 8000);
  });

  call.addEventListener(CallEvents.ToneReceived, function (e) {
    var t = String(e.tone);
    if (t === '9' && phase === 'msg') { playMessage(); return; }
    if (t !== '1' && t !== '2' && t !== '3') return;
    if (phase === 'bye') return;
    if (waitTimer) clearTimeout(waitTimer);
    phase = 'bye'; tone = t;
    report('answered', t, null, true);
    var bye = (data.bye || {})[t];
    if (bye) { lastPlayAt = Date.now(); call.startPlayback(bye, { loop: false }); }
    else call.hangup();
    setTimeout(function () { call.hangup(); }, 12000);
  });

  call.addEventListener(CallEvents.Failed, function (e) {
    var code = Number(e.code);
    report(code === 486 || code === 600 ? 'busy' : code === 480 || code === 408 || code === 487 || code === 603 ? 'no_answer' : 'failed', null, 'SIP ' + code + ' ' + (e.reason || ''));
  });

  call.addEventListener(CallEvents.Disconnected, function () {
    if (sent) { setTimeout(function () { VoxEngine.terminate(); }, 3000); return; }
    report('answered', null, 'go‘shak qo‘yildi');
  });
});
