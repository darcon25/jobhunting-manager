const fs = require('fs');
const path = require('path');

const appJs = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '../public/style.css'), 'utf8');
const pick = (name) => appJs.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}\\n`))[0];
const compactDef = appJs.match(/const COMPACT_SECTION[^\n]*/)[0] + "\n" + appJs.match(/const COMPACT_ITEM_MAX[^\n]*/)[0];
// eslint-disable-next-line no-new-func
const renderMarkdown = new Function(`${compactDef}\n${pick('escapeHtml')}\n${pick('renderMarkdown')}\nreturn renderMarkdown;`)();

describe('Skills / Education 緊湊排版', () => {
  const md = '## Work Experience\n- Drove NPI\n## Skills\n- Program management: NPI, risk\n- ODM/CM management\n## Education & Certifications\n- Master in PM';

  test('Skills 與 Education 的清單接成一段，工作經歷維持一般 bullet', () => {
    const html = renderMarkdown(md);
    expect(html).toMatch(/Work Experience<\/h2><ul class="r-bullets">/);
    expect(html).toMatch(/Skills<\/h2><ul class="r-bullets r-inline">/);
    expect(html).toMatch(/Education &amp; Certifications<\/h2><ul class="r-bullets r-inline">/);
  });

  test('接成一段時把「類別:」加粗，才分得出每一項', () => {
    expect(renderMarkdown(md)).toContain('<strong>Program management:</strong> NPI, risk</li>');
  });

  test('中文標題也適用', () => {
    expect(renderMarkdown('## 技能專長\n- 專案管理')).toContain('r-inline');
  });

  test('CSS 把 r-inline 排成兩欄，r-wide 獨佔一整行', () => {
    expect(css).toMatch(/\.r-inline\s*\{[^}]*grid-template-columns:\s*1fr 1fr/);
    expect(css).toMatch(/\.r-inline li\.r-wide\s*\{[^}]*grid-column:\s*1 \/ -1/);
  });

  test('同一區有任何長項目時整區改單欄，避免長短混排不對齊', () => {
    expect(css).toMatch(/\.r-inline:has\(li\.r-wide\)\s*\{[^}]*grid-template-columns:\s*1fr;/);
  });

  test('超過 45 字元的項目標成 r-wide，短的不標', () => {
    const html = renderMarkdown('## Skills\n- Short skill\n- ' + 'x'.repeat(46));
    expect(html).toContain('<li>Short skill</li>');
    expect(html).toContain('<li class="r-wide">');
  });
});

describe('空的項目符號', () => {
  test('只有「-」的一行不會印出來', () => {
    const html = renderMarkdown('## Education\n- M.PM\n-\n');
    expect(html).not.toContain('<p class="r-line">-</p>');
  });
});
