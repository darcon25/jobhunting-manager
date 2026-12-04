const fs = require('fs');
const path = require('path');

const appJs = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');

describe('匯出前提醒履歷超過一頁', () => {
  test('量高度時直接套用 style.css 裡的 @media print 規則，不另外抄一份樣式', () => {
    expect(appJs).toMatch(/function resumePrintHeightMm\(\)[\s\S]{0,800}CSSMediaRule[\s\S]{0,200}'print'[\s\S]{0,800}25\.4 \/ 96/);
  });

  test('量的時候寬度設成 Chrome 列印 A4 實際用的 794px，量完把樣式和寬度還原', () => {
    expect(appJs).toMatch(/function resumePrintHeightMm\(\)[\s\S]{0,1200}style\.width = '794px'[\s\S]{0,400}\.remove\(\)/);
  });

  test('超過 A4 一頁高度 297mm 才提醒', () => {
    expect(appJs).toMatch(/const A4_HEIGHT_MM = 297;/);
  });

  test('匯出 PDF 先量高度，超過就讓使用者選擇回去刪減或照樣匯出', () => {
    expect(appJs).toMatch(/async function proofreadThenPrint\(\) \{[\s\S]{0,700}resumePrintHeightMm\(\)[\s\S]{0,400}confirm\(/);
    expect(appJs).toContain('超過一頁 A4');
  });
});
