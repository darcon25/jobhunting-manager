const TOUR_STEPS = [
  { target: 'results', anchor: 'btn-edit-resume', text: '6/8：你的客製履歷完成了！按「✏️ 編輯」可以直接修改內容，改完記得儲存。', next: '下一步' },
  { target: 'btn-print', text: '7/8：改好就按這裡匯出 PDF。匯出前會先幫你做拼字檢查，在列印視窗選「另存為 PDF」。' },
  { target: 'app-list', placement: 'right', demo: true, text: '8/8：用左側看板追蹤每份應徵', next: '知道了' }
];

// 第 8 步的示範動畫：仿左側欄的直式看板，卡片是假資料，不會動到真正的應徵
const TOUR_BOARD_DEMO = `
  <div class="tour-demo-board">
    <div class="tour-demo-group g-todo"><div class="tour-demo-title">尚未投遞</div></div>
    <div class="tour-demo-group g-active"><div class="tour-demo-title">審核中</div></div>
    <div class="tour-demo-group g-rej"><div class="tour-demo-title">拒絕</div></div>
    <div class="tour-demo-group g-offer"><div class="tour-demo-title">錄取</div></div>
    <div class="tour-demo-card card-a"><b>Acme</b>Product Manager
      <div class="tour-demo-meta"><span class="a0">未投遞</span><span class="a1">已投 3 天</span><span class="a2">已投 14 天…</span><span class="a3">兩週未回覆</span></div>
    </div>
    <div class="tour-demo-card card-b"><b>Globex</b>Senior PM
      <div class="tour-demo-meta"><span class="b1">已投 5 天</span><span class="b2">拿到 offer！</span></div>
    </div>
    <div class="tour-demo-cursor">👆</div>
    <div class="tour-demo-party">🎉</div>
  </div>
  <div class="tour-demo-side">
    <ul class="tour-demo-steps">
      <li class="s1">① 投遞後，把卡片拖到「審核中」</li>
      <li class="s2">② 卡片會自動顯示已經投了幾天</li>
      <li class="s3">③ 滿兩週沒回音，自動移到「拒絕」</li>
      <li class="s4">④ 有好消息？拖到「錄取」🎉</li>
    </ul>
    <p class="tour-demo-hint">每張卡片都能用滑鼠拖拉換區。手動拖回「審核中」的卡片，就不會再被自動移走。之後每份新職缺，按「＋ 新增應徵」照「貼網址 → 分析 → 修改 → 匯出」做就好。</p>
  </div>`;

const tour = { step: -1 };

async function tourFetch(url, body) {
  const res = await fetch(url, body
    ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : undefined);
  return res.json();
}

function clearHighlight() {
  document.querySelectorAll('.tour-highlight').forEach(el => el.classList.remove('tour-highlight'));
}

function placeBubble(target, placement) {
  const bubble = document.getElementById('tour-bubble');
  const rect = target.getBoundingClientRect();
  const width = bubble.offsetWidth;
  if (placement === 'right') {
    const top = Math.max(12, Math.min(rect.top + 12, window.innerHeight - bubble.offsetHeight - 12));
    bubble.style.top = `${top + window.scrollY}px`;
    bubble.style.left = `${rect.right + 12 + window.scrollX}px`;
    return;
  }
  const top = rect.height > 200 ? rect.top + 12 : rect.bottom + 10;
  const left = Math.max(12, Math.min(rect.left + (rect.height > 200 ? 12 : rect.width - width), window.innerWidth - width - 12));
  bubble.style.top = `${top + window.scrollY}px`;
  bubble.style.left = `${left + window.scrollX}px`;
}

function showTourStep(i) {
  tour.step = i;
  const step = TOUR_STEPS[i];
  const target = document.getElementById(step.target);
  const anchor = document.getElementById(step.anchor || step.target);
  const bubble = document.getElementById('tour-bubble');
  clearHighlight();
  target.classList.add('tour-highlight');
  document.getElementById('tour-text').textContent = step.text;
  document.getElementById('tour-demo').innerHTML = step.demo ? TOUR_BOARD_DEMO : '';
  bubble.classList.toggle('tour-wide', Boolean(step.demo));
  const next = document.getElementById('btn-tour-next');
  next.textContent = step.next || '';
  next.classList.toggle('hidden', !step.next);
  document.getElementById('btn-tour-skip').classList.remove('hidden');
  bubble.classList.remove('hidden');
  if (step.placement !== 'right') anchor.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => placeBubble(anchor, step.placement), 400);
}

function hideTour() {
  tour.step = -1;
  clearHighlight();
  document.getElementById('tour-bubble').classList.add('hidden');
}

function markTourDone() {
  return tourFetch('/api/settings/onboarding', { tourDone: true });
}

async function startTour() {
  const settings = await tourFetch('/api/settings');
  if (settings.onboarding?.tourDone) return;
  showTourStep(0);
}

async function replayTour() {
  await tourFetch('/api/settings/onboarding', { rulesSeen: false, tourDone: false });
  hideTour();
  openOnboarding();
}

function setupTour() {
  document.addEventListener('analysis-done', () => startTour().catch(() => {}));
  document.getElementById('btn-tour-next').addEventListener('click', () => {
    if (tour.step === 0) {
      showTourStep(1);
    } else {
      hideTour();
      markTourDone();
    }
  });
  document.getElementById('btn-tour-skip').addEventListener('click', () => {
    hideTour();
    markTourDone();
  });
  document.getElementById('btn-replay-tour').addEventListener('click', replayTour);
  window.addEventListener('afterprint', () => {
    if (tour.step === 1) showTourStep(2);
  });
  window.addEventListener('resize', () => {
    if (tour.step >= 0) {
      const step = TOUR_STEPS[tour.step];
      placeBubble(document.getElementById(step.anchor || step.target), step.placement);
    }
  });
}
