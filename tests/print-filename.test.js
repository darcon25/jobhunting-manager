const fs = require('fs');
const path = require('path');
const { pdfFileTitle } = require('../public/pdf-title');

const appJs = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');

describe('pdfFileTitle', () => {
  test('名字 - 公司 - 職位 Resume', () => {
    expect(pdfFileTitle('# Jane Chen\n\n## Experience', 'Google', 'Product Manager')).toBe('Jane Chen - Google - Product Manager Resume');
  });

  test('沒有 # 標題 → 省略名字', () => {
    expect(pdfFileTitle('Jane Chen\n## Experience', 'Google', 'Product Manager')).toBe('Google - Product Manager Resume');
  });

  test('公司/職位是預設值 → 省略', () => {
    expect(pdfFileTitle('# Jane Chen', '新公司', '新職位')).toBe('Jane Chen Resume');
    expect(pdfFileTitle('# Jane Chen', ' ', undefined)).toBe('Jane Chen Resume');
  });

  test('全空 → Resume', () => {
    expect(pdfFileTitle('', '', '')).toBe('Resume');
  });

  test('## 不算名字', () => {
    expect(pdfFileTitle('## Summary\n# Late Name', 'Acme', '')).toBe('Late Name - Acme Resume');
  });
});

describe('列印時換 document.title', () => {
  test('beforeprint 呼叫 pdfFileTitle', () => {
    expect(appJs).toMatch(/addEventListener\('beforeprint'[\s\S]{0,400}document\.title = pdfFileTitle\(/);
    expect(appJs).not.toMatch(/PDF_FILE_TITLE/);
  });

  test('afterprint 還原原本的 document.title', () => {
    expect(appJs).toMatch(/addEventListener\('afterprint'[\s\S]{0,200}document\.title = /);
  });

  test('index.html 在 app.js 前載入 pdf-title.js', () => {
    expect(html.indexOf('src="pdf-title.js"')).toBeGreaterThan(-1);
    expect(html.indexOf('src="pdf-title.js"')).toBeLessThan(html.indexOf('src="app.js"'));
  });
});
