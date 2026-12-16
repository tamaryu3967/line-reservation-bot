/**
 * よくある質問への自動応答。
 * 「よくある質問」シートの A列＝キーワード（カンマ区切りで複数可）、B列＝答え。
 * お店の人がシートを書き換えるだけで、答えを変えられる。
 */

/** 「よくある質問」シートを返す。無ければ見本つきで作る */
function getFaqSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(CONFIG.FAQ_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.FAQ_SHEET_NAME);
    sheet.getRange(1, 1, 1, 2).setValues([['キーワード（カンマ区切り）', '答え']]).setFontWeight('bold');
    sheet.getRange(2, 1, FAQ_SAMPLES.length, 2).setValues(FAQ_SAMPLES);
    sheet.setColumnWidth(1, 220);
    sheet.setColumnWidth(2, 420);
    sheet.getRange('B:B').setWrap(true);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * 届いた文に、どれかのキーワードが含まれていれば、その答えを返す。
 * 見つからなければ null を返す。上の行ほど優先する。
 */
function findFaqAnswer_(text) {
  const sheet = getFaqSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return null;
  }
  const rows = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  for (const [keywordCell, answer] of rows) {
    const keywords = String(keywordCell)
      .split(/[,、，]/)            // 半角・全角のカンマと読点で区切る
      .map((k) => k.trim())
      .filter((k) => k !== '');
    if (answer && keywords.some((k) => text.includes(k))) {
      return String(answer);
    }
  }
  return null;
}

/** エディタから1回実行すると、「よくある質問」シートを作る（無いときだけ） */
function setupFaqSheet() {
  getFaqSheet_();
  console.log('「' + CONFIG.FAQ_SHEET_NAME + '」シートを用意しました');
}
