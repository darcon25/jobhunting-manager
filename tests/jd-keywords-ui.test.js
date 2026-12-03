const fs = require('fs');
const path = require('path');

const appJs = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');

describe('結果頁的公司最看重的五件事（CLA-26 / CLA-32）', () => {
  test('缺口報告上方有關鍵字清單容器', () => {
    expect(html).toMatch(/id="result-keywords"[\s\S]*id="result-matched"/);
  });

  test('displayResults 把 jd_keywords 渲染進清單，對不到母版的標成缺', () => {
    expect(appJs).toMatch(/getElementById\('result-keywords'\)/);
    expect(appJs).toMatch(/analysis\.jd_keywords/);
    expect(appJs).toMatch(/master_evidence/);
    expect(appJs).toContain('母版缺這項');
  });

  test('每件事列出 JD 原文出處，且不再顯示公司契合度', () => {
    expect(html).toContain('公司最看重的五件事');
    expect(appJs).toMatch(/k\.jd_quote/);
    expect(appJs).toContain('JD 原文');
    expect(html).not.toContain('result-culture-match');
    expect(appJs).not.toContain('company_fit');
  });
});
