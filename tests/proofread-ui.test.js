const fs = require('fs');
const path = require('path');

const appJs = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const pick = (name) => appJs.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}\\n`))[0];
// eslint-disable-next-line no-new-func
const applyProofreadFixes = new Function(`${pick('applyProofreadFixes')}\nreturn applyProofreadFixes;`)();

describe('匯出 PDF 前的拼字文法檢查（CLA-27）', () => {
  test('匯出 PDF 按鈕先跑檢查，不再直接 window.print', () => {
    expect(appJs).not.toMatch(/getElementById\('btn-print'\)\.addEventListener\('click', \(\) => window\.print\(\)\)/);
    expect(appJs).toMatch(/getElementById\('btn-print'\)\.addEventListener\('click', proofreadThenPrint\)/);
  });

  test('有錯誤清單面板與兩個按鈕', () => {
    expect(html).toContain('id="proofread-panel"');
    expect(html).toContain('id="btn-proofread-apply"');
    expect(html).toContain('id="btn-proofread-skip"');
  });

  test('只套用勾選的修正', () => {
    const md = { resume: 'global offfering matrix; tool utliziation', cover_letter: 'I am exited' };
    const issues = [
      { doc: 'resume', original: 'offfering', suggestion: 'offering' },
      { doc: 'resume', original: 'utliziation', suggestion: 'utilization' },
      { doc: 'cover_letter', original: 'I am exited', suggestion: 'I am excited' }
    ];
    const out = applyProofreadFixes(md, issues, [true, false, true]);
    expect(out).toEqual({ resume: 'global offering matrix; tool utliziation', cover_letter: 'I am excited' });
  });
});
