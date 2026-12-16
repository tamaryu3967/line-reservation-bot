/**
 * 前日リマインド。
 * 毎日 CONFIG.REMINDER_HOUR 時ごろに時間トリガーで sendReminders を動かし、
 * 翌日の「予約済」の予約に、LINE でお知らせを送る。
 * 送ったら「リマインド」列に送った日時を書き、同じ予約に二重に送らない。
 */
function sendReminders() {
  const tomorrow = addDays_(today_(), 1);
  const remindCol = RESERVATION_HEADERS.indexOf('リマインド') + 1;
  const sheet = getReservationSheet_();

  const targets = listReservations_().filter((r) =>
    r.date === tomorrow &&
    r.status === RES_STATUS.BOOKED &&
    sheet.getRange(r.row, remindCol).getValue() === '');   // まだ送っていないものだけ

  let sent = 0;
  targets.forEach((r) => {
    const code = push_(r.userId, [withMenu_(textMessage_(
      '【明日のご予約のお知らせ】\n' +
      '予約番号：' + r.id + '\n日時：' + formatDateJa_(r.date) + ' ' + r.time + '〜\n' +
      CONFIG.SHOP_NAME + 'でお待ちしています。\n' +
      'ご都合が悪くなったときは「予約を確認」からキャンセルできます。'))]);
    if (code === 200) {
      sheet.getRange(r.row, remindCol)
        .setValue('送信済 ' + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'MM/dd HH:mm'));
      sent++;
    }
    // 失敗したときは空欄のまま残す（次に動いたときにもう一度送る）
  });
  console.log('リマインド：' + tomorrow + ' の予約 ' + targets.length + ' 件中 ' + sent + ' 件を送りました');
}

/**
 * 毎日リマインドを送る時間トリガーを作る。エディタで1回だけ実行する。
 * 何度実行しても、sendReminders のトリガーは1つだけになる。
 */
function setupReminderTrigger() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'sendReminders')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendReminders')
    .timeBased()
    .everyDays(1)
    .atHour(CONFIG.REMINDER_HOUR)   // この時から1時間のどこかで動く（GAS の仕様）
    .inTimezone('Asia/Tokyo')
    .create();
  console.log('毎日 ' + CONFIG.REMINDER_HOUR + ' 時台にリマインドを送るトリガーを作りました');
}
