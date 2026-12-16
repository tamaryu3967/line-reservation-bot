/**
 * LINE Messaging API を呼ぶための小さな関数。
 * チャネルアクセストークンはコードに書かず、スクリプト プロパティ
 * LINE_CHANNEL_ACCESS_TOKEN に入れておく。
 */
const LINE_API = 'https://api.line.me/v2/bot';

/** スクリプト プロパティからトークンを読む。無ければ止める */
function getToken_() {
  const token = PropertiesService.getScriptProperties().getProperty('LINE_CHANNEL_ACCESS_TOKEN');
  if (!token) {
    throw new Error('スクリプト プロパティ LINE_CHANNEL_ACCESS_TOKEN が設定されていません');
  }
  return token;
}

/** LINE の API に POST する */
function callLine_(path, payload) {
  const res = UrlFetchApp.fetch(LINE_API + path, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + getToken_() },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true, // 失敗しても例外にせず、下でログに残す
  });
  const code = res.getResponseCode();
  if (code !== 200) {
    console.error('LINE API エラー ' + code + ' ' + path + ' ' + res.getContentText());
  }
  return code;
}

/**
 * 応答メッセージを送る（届いたメッセージへの返事。無料で何通でも送れる）。
 * replyToken は1回だけ・受け取ってから短い時間だけ使える。
 */
function reply_(replyToken, messages) {
  return callLine_('/message/reply', { replyToken: replyToken, messages: messages });
}

/**
 * プッシュメッセージを送る（Bot から自分で送るお知らせ）。
 * 無料プランでは、プッシュは月に送れる数に上限がある（応答メッセージは数えない）。
 */
function push_(userId, messages) {
  return callLine_('/message/push', { to: userId, messages: messages });
}

/** 文字だけのメッセージを作る */
function textMessage_(text) {
  return { type: 'text', text: text };
}

/**
 * メッセージの下にメニューのボタン（クイックリプライ）を付ける。
 * ボタンを押すと、その言葉がユーザーから送られたことになる。
 */
function withMenu_(message) {
  message.quickReply = {
    items: CONFIG.MENU.map((label) => ({
      type: 'action',
      action: { type: 'message', label: label, text: label },
    })),
  };
  return message;
}

/** 友だちの LINE の表示名を取る。取れなければ空の文字を返す */
function getDisplayName_(userId) {
  const res = UrlFetchApp.fetch(LINE_API + '/profile/' + encodeURIComponent(userId), {
    headers: { Authorization: 'Bearer ' + getToken_() },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) {
    console.error('プロフィールを取れませんでした ' + res.getResponseCode());
    return '';
  }
  return JSON.parse(res.getContentText()).displayName || '';
}

/**
 * ポストバック（ボタンを押したときに Bot だけに届くデータ）を読む。
 * 'action=time&date=2026-12-20&time=10:00' → { action: 'time', date: '2026-12-20', time: '10:00' }
 */
function parsePostback_(data) {
  const result = {};
  data.split('&').forEach((pair) => {
    const [key, value] = pair.split('=');
    result[decodeURIComponent(key)] = decodeURIComponent(value || '');
  });
  return result;
}
