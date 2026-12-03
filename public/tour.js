const TOUR_STEPS = [
  { target: 'results', anchor: 'btn-edit-resume', text: '6/7：你的客製履歷完成了！按「✏️ 編輯」可以直接修改內容，改完記得儲存。', next: '下一步' },
  { target: 'btn-print', text: '7/7：改好就按這裡匯出 PDF。匯出前會先幫你做拼字檢查，在列印視窗選「另存為 PDF」。' }
];
const TOUR_DONE_TEXT = '🎉 完成！之後每份新職缺，按「＋ 新增應徵」照「貼網址 → 分析 → 修改 → 匯出」做就好。';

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

function placeBubble(target) {
  const bubble = document.getElementById('tour-bubble');
  const rect = target.getBoundingClientRect();
  const width = bubble.offsetWidth;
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
  const next = document.getElementById('btn-tour-next');
  next.textContent = step.next || '';
  next.classList.toggle('hidden', !step.next);
  document.getElementById('btn-tour-skip').classList.remove('hidden');
  bubble.classList.remove('hidden');
  anchor.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => placeBubble(anchor), 400);
}

function hideTour() {
  tour.step = -1;
  clearHighlight();
  document.getElementById('tour-bubble').classList.add('hidden');
}

function markTourDone() {
  return tourFetch('/api/settings/onboarding', { tourDone: true });
}

function finishTour() {
  clearHighlight();
  tour.step = -1;
  document.getElementById('tour-text').textContent = TOUR_DONE_TEXT;
  const next = document.getElementById('btn-tour-next');
  next.textContent = '關閉';
  next.classList.remove('hidden');
  document.getElementById('btn-tour-skip').classList.add('hidden');
  markTourDone();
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
    if (tour.step === 0) showTourStep(1);
    else hideTour();
  });
  document.getElementById('btn-tour-skip').addEventListener('click', () => {
    hideTour();
    markTourDone();
  });
  document.getElementById('btn-replay-tour').addEventListener('click', replayTour);
  window.addEventListener('afterprint', () => {
    if (tour.step === 1) finishTour();
  });
  window.addEventListener('resize', () => {
    if (tour.step >= 0) {
      const step = TOUR_STEPS[tour.step];
      placeBubble(document.getElementById(step.anchor || step.target));
    }
  });
}
