const fs = require('fs');
const path = require('path');

const appJs = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const renderMonth = new Function(appJs.match(/const WEEKDAYS[^\n]*\n/)[0] + appJs.match(/function renderMonth[\s\S]*?\n\}\n/)[0] + '\nreturn renderMonth;')();

describe('側欄日曆（CLA-35）', () => {
  const now = new Date(2026, 11, 2);

  test('側欄按鈕下方有日曆容器與本月／下個月分頁', () => {
    expect(html).toMatch(/id="btn-signature"[\s\S]*id="sidebar-calendar"[\s\S]*class="app-list"/);
    expect(appJs).toContain('本月');
    expect(appJs).toContain('下個月');
  });

  test('本月：標題、星期起始位置、天數與今天', () => {
    const out = renderMonth(0, now);
    expect(out).toContain('2026 年 12 月');
    expect((out.match(/class="cal-blank"/g) || []).length).toBe(2);
    expect((out.match(/class="cal-d[ "]/g) || []).length).toBe(31);
    expect(out).toMatch(/cal-today[^>]*>2</);
  });

  test('下個月跨年，且不標今天', () => {
    const out = renderMonth(1, now);
    expect(out).toContain('2027 年 1 月');
    expect(out).not.toContain('cal-today');
  });
});
