const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');

describe('分析規則面板', () => {
  test('📐 分析規則按鈕緊接在母版履歷下方', () => {
    expect(html).toMatch(/id="btn-master-resume"[^\n]*\n\s*<button id="btn-rules"[^>]*>📐 分析規則<\/button>/);
  });

  test('面板有編輯框、儲存、還原預設、關閉', () => {
    for (const id of ['rules-panel', 'rules-text', 'btn-rules-save', 'btn-rules-reset', 'btn-rules-close', 'rules-sections']) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  test('前端呼叫 /rules 與 /rules/reset，還原前先確認', () => {
    expect(appJs).toMatch(/api\('GET', '\/rules'\)/);
    expect(appJs).toMatch(/api\('PUT', '\/rules'/);
    expect(appJs).toMatch(/confirm\('確定要還原成預設規則？目前內容會先備份。'\)[\s\S]{0,200}api\('POST', '\/rules\/reset'\)/);
  });
});
