/**
 * 予約の受付。
 * 流れ：「予約する」→ 日付を選ぶ → 空いている時間を選ぶ → 確認 → 「予約一覧」シートに記録
 */

/** 「予約一覧」シートを返す。無ければ見出しつきで作る */
function getReservationSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(CONFIG.RESERVATION_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.RESERVATION_SHEET_NAME, 0);
    sheet.getRange(1, 1, 1, RESERVATION_HEADERS.length)
      .setValues([RESERVATION_HEADERS]).setFontWeight('bold');
    // 予約日・時間は「文字」として保存する（日付や時刻に自動変換されないように）
    sheet.getRange('C:D').setNumberFormat('@');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** シートの予約を、扱いやすい形（オブジェクトの配列）で読む */
function listReservations_() {
  const sheet = getReservationSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return [];
  }
  const tz = sheet.getParent().getSpreadsheetTimeZone();
  return sheet.getRange(2, 1, lastRow - 1, RESERVATION_HEADERS.length).getValues()
    .map((r, i) => ({
      row: i + 2,
      id: String(r[0]),
      date: normalizeCell_(r[2], tz, 'yyyy-MM-dd'),
      time: normalizeCell_(r[3], tz, 'HH:mm'),
      name: String(r[4]),
      userId: String(r[5]),
      status: String(r[6]),
    }));
}

/**
 * シートの値を決まった形の文字にそろえる。
 * 予約日・時間は、シートが自動で日付や時刻に変えてしまうことがあるので、
 * 日付（Date）で入っていても文字で入っていても、'2026-12-20' や '10:00' の形にする。
 */
function normalizeCell_(value, tz, pattern) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, tz, pattern);
  }
  const text = String(value).trim();
  // '9:00' のように時が1桁なら '09:00' にそろえる
  return /^\d:\d\d$/.test(text) ? '0' + text : text;
}

/** 今日の日付 'yyyy-MM-dd' と、今の時刻 'HH:mm' */
function today_() {
  return Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');
}
function nowTime_() {
  return Utilities.formatDate(new Date(), 'Asia/Tokyo', 'HH:mm');
}

/** 'yyyy-MM-dd' に日数を足す */
function addDays_(date, days) {
  const d = new Date(date + 'T00:00:00+09:00');
  d.setDate(d.getDate() + days);
  return Utilities.formatDate(d, 'Asia/Tokyo', 'yyyy-MM-dd');
}

/** '2026-12-20' → '12月20日(日)' */
function formatDateJa_(date) {
  const d = new Date(date + 'T00:00:00+09:00');
  const youbi = ['日', '月', '火', '水', '木', '金', '土'][d.getDay()];
  return Utilities.formatDate(d, 'Asia/Tokyo', 'M月d日') + '(' + youbi + ')';
}

/** 定休日かどうか */
function isClosed_(date) {
  return CONFIG.CLOSED_DAYS.includes(new Date(date + 'T00:00:00+09:00').getDay());
}

/** その日の空いている時間（'10:00' など）の一覧 */
function availableSlots_(date) {
  if (isClosed_(date)) {
    return [];
  }
  const booked = listReservations_()
    .filter((r) => r.date === date && r.status === RES_STATUS.BOOKED)
    .map((r) => r.time);
  const isToday = date === today_();
  const now = nowTime_();

  const slots = [];
  for (let m = CONFIG.OPEN_HOUR * 60; m <= CONFIG.LAST_START_HOUR * 60; m += CONFIG.SLOT_MINUTES) {
    const time = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    if (booked.includes(time)) continue;   // もう埋まっている
    if (isToday && time <= now) continue;   // 今日の、もう過ぎた時間
    slots.push(time);
  }
  return slots;
}

/** この人の、これからの予約（無ければ null） */
function findUpcoming_(userId) {
  const today = today_();
  return listReservations_().find((r) =>
    r.userId === userId && r.status === RES_STATUS.BOOKED && r.date >= today) || null;
}

/** 日付を選ぶボタン（LINE のカレンダーが開く）つきのメッセージ */
function datePickerMessage_(text) {
  const today = today_();
  const message = textMessage_(text);
  message.quickReply = {
    items: [{
      type: 'action',
      action: {
        type: 'datetimepicker', label: '日付を選ぶ', data: 'action=date', mode: 'date',
        initial: today, min: today, max: addDays_(today, CONFIG.DAYS_AHEAD),
      },
    }],
  };
  return message;
}

/** ①「予約する」が送られたとき */
function startReservation_(replyToken, userId) {
  const upcoming = findUpcoming_(userId);
  if (upcoming) {
    reply_(replyToken, [withMenu_(textMessage_(
      'すでにご予約があります（' + formatDateJa_(upcoming.date) + ' ' + upcoming.time + '〜）。\n' +
      'ご予約は1件までです。内容は「予約を確認」から見られます。'))]);
    return;
  }
  reply_(replyToken, [datePickerMessage_('ご希望の日付を選んでください。')]);
}

/** ② 日付が選ばれたとき：空いている時間をボタンで出す */
function onPickDate_(replyToken, date) {
  if (isClosed_(date)) {
    reply_(replyToken, [datePickerMessage_(formatDateJa_(date) + 'は定休日です。別の日を選んでください。')]);
    return;
  }
  const slots = availableSlots_(date);
  if (slots.length === 0) {
    reply_(replyToken, [datePickerMessage_(formatDateJa_(date) + 'は空きがありません。別の日を選んでください。')]);
    return;
  }
  const message = textMessage_(formatDateJa_(date) + 'の空いている時間です。選んでください。');
  message.quickReply = {
    items: slots.map((time) => ({
      type: 'action',
      action: {
        type: 'postback', label: time,
        data: 'action=time&date=' + date + '&time=' + time,
        displayText: formatDateJa_(date) + ' ' + time,
      },
    })),
  };
  reply_(replyToken, [message]);
}

/** ③ 時間が選ばれたとき：確認する */
function onPickTime_(replyToken, date, time) {
  reply_(replyToken, [{
    type: 'template',
    altText: '予約内容の確認',
    template: {
      type: 'confirm',
      text: formatDateJa_(date) + ' ' + time + '〜\nこの内容で予約しますか？',
      actions: [
        { type: 'postback', label: '予約する', data: 'action=book&date=' + date + '&time=' + time, displayText: 'この内容で予約する' },
        { type: 'postback', label: 'やめる', data: 'action=abort', displayText: 'やめる' },
      ],
    },
  }]);
}

/** ④「予約する」が押されたとき：シートに記録する */
function onBook_(replyToken, userId, date, time) {
  // 2人が同じ枠を同時に取らないよう、確認から記録までをロックの中で行う
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let id;
  try {
    if (findUpcoming_(userId)) {
      reply_(replyToken, [withMenu_(textMessage_('すでにご予約があります。内容は「予約を確認」から見られます。'))]);
      return;
    }
    if (!availableSlots_(date).includes(time)) {
      reply_(replyToken, [datePickerMessage_('すみません、その時間は埋まってしまいました。もう一度日付から選んでください。')]);
      return;
    }
    id = nextReservationId_();
    getReservationSheet_().appendRow([
      id, Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm:ss'),
      date, time, getDisplayName_(userId), userId, RES_STATUS.BOOKED, '',
    ]);
  } finally {
    lock.releaseLock();
  }
  reply_(replyToken, [withMenu_(textMessage_(
    'ご予約を受け付けました。\n予約番号：' + id + '\n日時：' + formatDateJa_(date) + ' ' + time + '〜\n' +
    'ご来店をお待ちしています。'))]);
}

/** 予約番号を R-001 の形で振る（最後の番号はスクリプト プロパティに保存） */
function nextReservationId_() {
  const props = PropertiesService.getScriptProperties();
  const next = Number(props.getProperty('LAST_RESERVATION_NO') || 0) + 1;
  props.setProperty('LAST_RESERVATION_NO', String(next));
  return CONFIG.RESERVATION_ID_PREFIX + String(next).padStart(3, '0');
}

/** ⑤「予約を確認」が送られたとき：これからの予約と、キャンセルのボタンを出す */
function showReservation_(replyToken, userId) {
  const r = findUpcoming_(userId);
  if (!r) {
    reply_(replyToken, [withMenu_(textMessage_('これからのご予約はありません。'))]);
    return;
  }
  reply_(replyToken, [{
    type: 'template',
    altText: 'ご予約の確認',
    template: {
      type: 'confirm',
      text: 'ご予約の内容です。\n予約番号：' + r.id + '\n日時：' + formatDateJa_(r.date) + ' ' + r.time + '〜',
      actions: [
        { type: 'postback', label: 'キャンセルする', data: 'action=askCancel&id=' + r.id, displayText: 'キャンセルしたい' },
        { type: 'postback', label: 'このまま', data: 'action=keep', displayText: 'このまま' },
      ],
    },
  }]);
}

/** ⑥「キャンセルする」が押されたとき：本当にキャンセルするか、もう一度聞く */
function askCancel_(replyToken, userId, id) {
  const r = findUpcoming_(userId);
  if (!r || r.id !== id) {
    reply_(replyToken, [withMenu_(textMessage_('そのご予約は見つかりませんでした。'))]);
    return;
  }
  reply_(replyToken, [{
    type: 'template',
    altText: 'キャンセルの確認',
    template: {
      type: 'confirm',
      text: formatDateJa_(r.date) + ' ' + r.time + '〜のご予約をキャンセルします。よろしいですか？',
      actions: [
        { type: 'postback', label: 'キャンセルする', data: 'action=cancel&id=' + r.id, displayText: 'キャンセルする' },
        { type: 'postback', label: 'やめる', data: 'action=keep', displayText: 'やめる' },
      ],
    },
  }]);
}

/** ⑦ キャンセルを確定する：「状態」を「キャンセル」に書き換える */
function onCancel_(replyToken, userId, id) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let r;
  try {
    r = findUpcoming_(userId);
    // 本人の、まだ「予約済」の予約だけをキャンセルできる
    if (!r || r.id !== id) {
      reply_(replyToken, [withMenu_(textMessage_('そのご予約は見つかりませんでした。'))]);
      return;
    }
    const statusCol = RESERVATION_HEADERS.indexOf('状態') + 1;
    getReservationSheet_().getRange(r.row, statusCol).setValue(RES_STATUS.CANCELED);
  } finally {
    lock.releaseLock();
  }
  reply_(replyToken, [withMenu_(textMessage_(
    'ご予約（' + r.id + '／' + formatDateJa_(r.date) + ' ' + r.time + '〜）をキャンセルしました。\n' +
    'またのご予約をお待ちしています。'))]);
}
