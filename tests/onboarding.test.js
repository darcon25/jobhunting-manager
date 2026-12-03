const fs = require('fs');
const path = require('path');
const { onboardingSteps, shouldOpenOnboarding } = require('../public/onboarding');

const read = (f) => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');
const appJs = read('app.js');
const html = read('index.html');
const onboardingJs = read('onboarding.js');

describe('onboardingSteps', () => {
  test('全新使用者從步驟 1 開始', () => {
    expect(onboardingSteps({ hasKey: false, hasResume: false, rulesSeen: false })).toEqual({ done: [false, false, false, false, false], current: 0 });
  });

  test('只設定好 AI → 停在步驟 2', () => {
    const s = onboardingSteps({ hasKey: true, hasResume: false, rulesSeen: false });
    expect(s.current).toBe(1);
    expect(s.done[0]).toBe(true);
  });

  test('有履歷但沒設定 AI → 仍從步驟 1 開始', () => {
    expect(onboardingSteps({ hasKey: false, hasResume: true, rulesSeen: true }).current).toBe(0);
  });

  test('前三步都完成 → 停在步驟 4（貼職缺網址）', () => {
    expect(onboardingSteps({ hasKey: true, hasResume: true, rulesSeen: true }).current).toBe(3);
  });
});

describe('shouldOpenOnboarding', () => {
  const ready = { hasKey: true, hasResume: true, rulesSeen: true };
  test('前三步完成但還沒有任何應徵 → 仍要開（停在步驟 4）', () => {
    expect(shouldOpenOnboarding({ ...ready, hasApplication: false })).toBe(true);
  });
  test('前三步完成且已有應徵 → 不開', () => {
    expect(shouldOpenOnboarding({ ...ready, hasApplication: true })).toBe(false);
  });
  test('已有應徵但沒設定 AI → 要開', () => {
    expect(shouldOpenOnboarding({ ...ready, hasKey: false, hasApplication: true })).toBe(true);
  });
});

describe('小精靈接線', () => {
  test('runAnalysis 成功路徑發出 analysis-done 事件', () => {
    expect(appJs).toMatch(/displayResults\(analysis\);[\s\S]{0,300}document\.dispatchEvent\(new CustomEvent\('analysis-done'\)\)/);
  });

  test('app.js 初始化時呼叫 startOnboardingIfNeeded', () => {
    expect(appJs).toMatch(/\nstartOnboardingIfNeeded\(\);/);
  });

  test('onboarding.js 在 app.js 之前載入，並有視窗 DOM', () => {
    expect(html.indexOf('src="onboarding.js"')).toBeGreaterThan(-1);
    expect(html.indexOf('src="onboarding.js"')).toBeLessThan(html.indexOf('src="app.js"'));
    for (const id of ['onboarding-modal', 'onboarding-steps', 'onboarding-body', 'btn-onboarding-later', 'btn-onboarding-next']) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  test('步驟 4 讀不到時教使用者手動貼（含 104）', () => {
    expect(onboardingJs).toContain('這個網站不讓程式自動讀取（例如 104）。請打開職缺頁面，把公司、職位和職缺內容複製貼到下面。');
  });

  test('步驟 3 只介紹規則，按下後記錄 rulesSeen', () => {
    expect(onboardingJs).toContain('用預設規則，下一步');
    expect(onboardingJs).toMatch(/\/api\/settings\/onboarding[\s\S]{0,80}rulesSeen: true/);
  });

  test('步驟 5 建立應徵並開始分析', () => {
    expect(onboardingJs).toMatch(/await newApplication\(\);[\s\S]{0,600}await saveCurrentApp\(\);[\s\S]{0,80}runAnalysis\(\);/);
  });
});

describe('導覽泡泡（步驟 6～7）', () => {
  const tourJs = read('tour.js');

  test('tour.js 監聽 analysis-done，且在 app.js 之前載入', () => {
    expect(tourJs).toMatch(/document\.addEventListener\('analysis-done'/);
    expect(html.indexOf('src="tour.js"')).toBeGreaterThan(-1);
    expect(html.indexOf('src="tour.js"')).toBeLessThan(html.indexOf('src="app.js"'));
  });

  test('步驟 6、7 文案與目標', () => {
    expect(tourJs).toContain("target: 'results'");
    expect(tourJs).toContain('6/7：你的客製履歷完成了！按「✏️ 編輯」可以直接修改內容，改完記得儲存。');
    expect(tourJs).toContain("target: 'btn-print'");
    expect(tourJs).toContain('7/7：改好就按這裡匯出 PDF。匯出前會先幫你做拼字檢查，在列印視窗選「另存為 PDF」。');
  });

  test('afterprint 完成導覽並送 tourDone: true', () => {
    expect(tourJs).toMatch(/addEventListener\('afterprint'[\s\S]{0,300}finishTour\(/);
    expect(tourJs).toMatch(/function markTourDone[\s\S]{0,200}tourDone: true/);
    expect(tourJs).toContain('🎉 完成！之後每份新職缺，按「＋ 新增應徵」照「貼網址 → 分析 → 修改 → 匯出」做就好。');
  });

  test('跳過導覽也送 tourDone', () => {
    expect(tourJs).toMatch(/btn-tour-skip[\s\S]{0,200}markTourDone\(\)/);
  });

  test('有 ？ 重看導覽，會重設狀態並開啟小精靈', () => {
    expect(html).toMatch(/<button id="btn-replay-tour"[^>]*>？ 重看導覽<\/button>/);
    expect(tourJs).toMatch(/rulesSeen: false, tourDone: false[\s\S]{0,200}openOnboarding\(\)/);
  });

  test('列印時隱藏泡泡與外框', () => {
    expect(read('style.css')).toMatch(/@media print[\s\S]{0,200}\.tour-bubble/);
  });
});
