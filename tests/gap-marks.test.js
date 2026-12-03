const fs = require('fs');
const path = require('path');

const appJs = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const pick = (name) => appJs.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}\\n`))[0];
// eslint-disable-next-line no-new-func
const annotateGaps = new Function(`${pick('escapeHtml')}\n${pick('annotateGaps')}\nreturn annotateGaps;`)();

describe('履歷上的缺口標記', () => {
  test('anchor 帶著 Markdown 項目符號「- 」也要標得到', () => {
    const html = '<ul><li>Drove end-to-end NPI for Acme X1.</li></ul>';
    const out = annotateGaps(html, [{ item: 'NPI', coverage: 'addressed', resume_anchor: '- Drove end-to-end NPI for Acme X1.' }]);
    expect(out).toContain('<mark class="gap-mark addressed"');
    expect(annotateGaps.lastHit).toBe(1);
  });

  test('anchor 有引號也標得到（畫面上的引號已轉成 &quot;）', () => {
    const html = '<ul><li>Took &quot;Widgetly&quot; to mass production.</li></ul>';
    annotateGaps(html, [{ item: 'CE', coverage: 'partial', resume_anchor: '- Took "Widgetly" to mass production.' }]);
    expect(annotateGaps.lastHit).toBe(1);
  });

  test('同一句被兩個項目引用時只標一次，也不算對不上', () => {
    const html = '<ul><li>Managed Globex ODM execution.</li></ul>';
    const out = annotateGaps(html, [
      { item: 'RFQ', coverage: 'partial', resume_anchor: '- Managed Globex ODM execution.' },
      { item: 'ODM', coverage: 'addressed', resume_anchor: 'Managed Globex ODM execution.' }
    ]);
    expect(out.match(/<mark/g)).toHaveLength(1);
    expect(annotateGaps.lastHit).toBe(annotateGaps.lastTotal);
  });

  test('欠缺項目卡片標出「無法支撐」或「偏弱」，才對得上圖例的數字', () => {
    expect(appJs).toMatch(/coverage === 'not_addressed'[\s\S]{0,200}履歷無法支撐/);
    expect(appJs).toMatch(/coverage === 'partial'[\s\S]{0,200}有帶到但偏弱/);
  });
});
