const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const js = fs.readFileSync(path.join(__dirname, '../public/ai-settings.js'), 'utf8');
const appJs = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');

describe('⚙ AI 設定', () => {
  test('側欄按鈕在分析規則下方，並有設定面板', () => {
    expect(html).toMatch(/id="btn-rules"[^\n]*\n\s*<button id="btn-ai-settings"[^>]*>⚙ AI 設定<\/button>/);
    expect(html).toContain('id="ai-settings-panel"');
    expect(html).toContain('id="ai-settings-form"');
  });

  test('ai-settings.js 在 app.js 之前載入', () => {
    expect(html.indexOf('src="ai-settings.js"')).toBeGreaterThan(-1);
    expect(html.indexOf('src="ai-settings.js"')).toBeLessThan(html.indexOf('src="app.js"'));
  });

  test('先測試連線，成功才儲存', () => {
    expect(js).toMatch(/function renderAiSettingsForm\(container, \{ onSaved \} = \{\}\)/);
    expect(js).toMatch(/'\/api\/settings\/test'[\s\S]*?if \(!result\.ok\)[\s\S]*?return;[\s\S]*?method: 'PUT'/);
  });

  test('附白話說明與申請 Key 連結', () => {
    expect(js).toContain('API Key 就像一把鑰匙，讓這個工具用你的帳號呼叫 AI。費用由服務商依用量向你收取，Key 只存在你自己電腦的 data/config.json。');
    expect(js).toMatch(/target="_blank"/);
    expect(js).toContain('自行輸入');
  });

  test('app.js 開啟面板時呼叫 renderAiSettingsForm', () => {
    expect(appJs).toMatch(/renderAiSettingsForm\(document\.getElementById\('ai-settings-form'\)/);
  });
});
