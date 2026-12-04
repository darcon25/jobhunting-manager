const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '../public/style.css'), 'utf8');

function printBlocks(source) {
  const blocks = [];
  const re = /@media\s+print\s*\{/g;
  let m;
  while ((m = re.exec(source))) {
    let depth = 1;
    let i = re.lastIndex;
    while (i < source.length && depth > 0) {
      if (source[i] === '{') depth++;
      else if (source[i] === '}') depth--;
      i++;
    }
    blocks.push(source.slice(re.lastIndex, i - 1));
  }
  return blocks.join('\n');
}

describe('列印樣式', () => {
  const printCss = printBlocks(css);

  test('螢幕版把 .layout 鎖成一個視窗高且裁切', () => {
    expect(css).toMatch(/\.layout\s*\{[^}]*height:\s*100vh/);
    expect(css).toMatch(/\.layout\s*\{[^}]*overflow:\s*hidden/);
  });

  test('列印時 html/body 不再被鎖高度', () => {
    expect(printCss).toMatch(/html,\s*body\s*\{[^}]*height:\s*auto/);
  });

  test('列印時 .layout 解除高度限制與裁切，內容才能跨頁', () => {
    expect(printCss).toMatch(/\.layout\s*\{[^}]*height:\s*auto/);
    expect(printCss).toMatch(/\.layout\s*\{[^}]*overflow:\s*visible/);
  });

  test('列印時 .main 不再自行捲動', () => {
    expect(printCss).toMatch(/\.main\s*\{[^}]*overflow:\s*visible/);
    expect(printCss).toMatch(/\.main\s*\{[^}]*height:\s*auto/);
  });
});

describe('列印頁首頁尾（CLA-14）', () => {
  const printCss = printBlocks(css);

  it('設定 @page margin 0，讓瀏覽器沒有空間印出標題／網址／日期／頁碼', () => {
    // 實測：不設 @page 時 Chrome 會在四角印上 MaxJobhunting、localhost:3000、
    // 日期與頁碼（PDF 內容流多出約 40KB）。margin 0 之後與關閉頁首頁尾的輸出一致。
    expect(printCss).toMatch(/@page\s*\{[^}]*margin:\s*0/);
  });

  it('明確指定 A4，不跟著瀏覽器預設走（headless Chrome 預設是 US Letter）', () => {
    // Letter 比 A4 短 18mm，剛好一頁的履歷會被擠成兩頁。
    expect(printCss).toMatch(/@page\s*\{[^}]*size:\s*A4/);
  });

  it('紙張沒有邊界後，文件自己要補留白，不能讓文字貼齊紙緣', () => {
    const beam = printCss.match(/\.beamjobs\s*\{[^}]*\}/);
    expect(beam).not.toBeNull();
    expect(beam[0]).toMatch(/padding:\s*\d+(\.\d+)?mm/);
  });
});

describe('列印間距（CLA-15）', () => {
  const printCss = printBlocks(css);

  it('列印時縮小章節與職位間距，這是把履歷壓進一頁的關鍵', () => {
    // 實測：只縮 padding 或 bullet 間距仍是 2 頁（291mm / 288mm），
    // 加上章節與職位間距才降到 275mm，實際列印 1 頁。
    expect(printCss).toMatch(/\.r-section\s*\{[^}]*margin:\s*15px/);
    expect(printCss).toMatch(/\.r-role\s*\{[^}]*margin:\s*10px/);
    expect(printCss).toMatch(/\.r-bullets li\s*\{[^}]*margin:\s*2px/);
  });

  it('螢幕上的間距不受影響，只有列印時才縮', () => {
    const screenOnly = css.replace(/@media print\s*\{[\s\S]*?\n\}/g, '');
    expect(screenOnly).toMatch(/\.beamjobs \.r-section\s*\{[^}]*margin:\s*20px/);
    expect(screenOnly).toMatch(/\.beamjobs \.r-bullets li\s*\{[^}]*margin:\s*3px/);
  });
});

describe('列印密度（2026-11-10）', () => {
  const printCss = (() => {
    const i = css.indexOf('@media print');
    return css.slice(i);
  })();
  test('列印時不沿用畫面的 1.8 行高', () => {
    expect(printCss).toMatch(/\.resume-output\s*\{[^}]*line-height:\s*1\.4/);
    expect(printCss).toMatch(/\.resume-output\s*\{[^}]*font-size:\s*10\.5pt/);
  });
});

describe('履歷超出一頁時的分頁', () => {
  const printCss = printBlocks(css);

  it('續頁也有上下邊距：padding 跟著每一頁複製', () => {
    const beam = printCss.match(/\.beamjobs\s*\{[^}]*\}/);
    expect(beam[0]).toMatch(/box-decoration-break:\s*clone/);
  });

  it('章節與職位標題不會孤零零留在頁尾', () => {
    expect(printCss).toMatch(/\.beamjobs \.r-section,\s*\.beamjobs \.r-role\s*\{[^}]*break-after:\s*avoid/);
  });

  it('單一 bullet 和兩欄短清單不會被切成兩半', () => {
    expect(printCss).toMatch(/\.beamjobs \.r-bullets li,\s*\.beamjobs ul\.r-inline\s*\{[^}]*break-inside:\s*avoid/);
  });
});
