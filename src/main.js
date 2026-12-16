/**
 * LINE から Webhook（イベントの知らせ）が届くと呼ばれる。
 * Web アプリとしてデプロイしたときの URL を、LINE Developers の Webhook URL に設定する。
 */
function doPost(e) {
  const body = JSON.parse(e.postData.contents);
  body.events.forEach(function (event) {
    try {
      handleEvent_(event);
    } catch (err) {
      // 1件で失敗しても、ほかのイベントは処理を続ける
      console.error(err && err.stack ? err.stack : err);
    }
  });
  // LINE には 200 を返せばよい（中身は見られない）
  return ContentService.createTextOutput('OK');
}

/** イベント1件を処理する */
function handleEvent_(event) {
  // 友だち追加（ブロック解除も含む）されたとき：あいさつとメニュー
  if (event.type === 'follow') {
    reply_(event.replyToken, [
      withMenu_(textMessage_(
        '友だち追加ありがとうございます。' + CONFIG.SHOP_NAME + 'の予約受付Botです。\n' +
        '下のボタンから選ぶか、知りたいこと（営業時間・料金など）を送ってください。'
      )),
    ]);
    return;
  }

  // ボタン（ポストバック）が押されたとき：予約の流れ
  if (event.type === 'postback') {
    const data = parsePostback_(event.postback.data);
    if (data.action === 'date') {
      onPickDate_(event.replyToken, event.postback.params.date);
    } else if (data.action === 'time') {
      onPickTime_(event.replyToken, data.date, data.time);
    } else if (data.action === 'book') {
      onBook_(event.replyToken, event.source.userId, data.date, data.time);
    } else if (data.action === 'abort') {
      reply_(event.replyToken, [withMenu_(textMessage_('予約をやめました。'))]);
    } else if (data.action === 'askCancel') {
      askCancel_(event.replyToken, event.source.userId, data.id);
    } else if (data.action === 'cancel') {
      onCancel_(event.replyToken, event.source.userId, data.id);
    } else if (data.action === 'keep') {
      reply_(event.replyToken, [withMenu_(textMessage_('ご予約はそのままです。ご来店をお待ちしています。'))]);
    }
    return;
  }

  if (event.type !== 'message' || event.message.type !== 'text') {
    return; // 文字以外（スタンプ・画像など）は何もしない
  }
  const text = event.message.text.trim();

  if (text === '予約する') {
    startReservation_(event.replyToken, event.source.userId);
    return;
  }
  if (text === '予約を確認') {
    showReservation_(event.replyToken, event.source.userId);
    return;
  }

  // よくある質問のキーワードが含まれていれば、その答えを返す
  const answer = findFaqAnswer_(text);
  if (answer) {
    reply_(event.replyToken, [withMenu_(textMessage_(answer))]);
    return;
  }

  // どれにも当てはまらないとき
  reply_(event.replyToken, [
    withMenu_(textMessage_('すみません、うまく分かりませんでした。下のボタンから選んでください。')),
  ]);
}

/** 権限の承認用。エディタで1回だけ実行する（外部への通信の許可を出すため） */
function authorize() {
  UrlFetchApp.fetch('https://api.line.me/v2/bot/info', {
    headers: { Authorization: 'Bearer ' + getToken_() },
    muteHttpExceptions: true,
  });
  console.log('承認できました');
}
