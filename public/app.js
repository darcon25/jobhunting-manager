let currentAppId = null;
let resumeBase = '';
let draggingId = null;

const STATUSES = ['todo', 'active', 'rejected', 'offer'];

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function daysSince(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const now = new Date();
  return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y, m - 1, d)) / 86400000);
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function renderMonth(offset, now) {
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const y = first.getFullYear();
  const m = first.getMonth();
  const days = new Date(y, m + 1, 0).getDate();
  let html = `<div class="cal-title">${y} 年 ${m + 1} 月</div><div class="cal-grid">`;
  html += WEEKDAYS.map(w => `<div class="cal-w">${w}</div>`).join('');
  for (let i = 0; i < first.getDay(); i++) html += '<div class="cal-blank"></div>';
  for (let d = 1; d <= days; d++) {
    const dow = (first.getDay() + d - 1) % 7;
    const cls = ['cal-d'];
    if (dow === 0 || dow === 6) cls.push('cal-weekend');
    if (offset === 0 && d < now.getDate()) cls.push('cal-past');
    if (offset === 0 && d === now.getDate()) cls.push('cal-today');
    html += `<div class="${cls.join(' ')}">${d}</div>`;
  }
  return html + '</div>';
}

let calendarOffset = 0;

function renderSidebarCalendar() {
  const el = document.getElementById('sidebar-calendar');
  const tab = (offset, label) =>
    `<button class="cal-tab${calendarOffset === offset ? ' on' : ''}" data-offset="${offset}">${label}</button>`;
  el.innerHTML = `<div class="cal-tabs">${tab(0, '本月')}${tab(1, '下個月')}</div>${renderMonth(calendarOffset, new Date())}`;
  el.querySelectorAll('.cal-tab').forEach(b => b.addEventListener('click', () => {
    calendarOffset = Number(b.dataset.offset);
    renderSidebarCalendar();
  }));
}

function shortDate(iso) {
  return iso ? iso.slice(5).replace('-', '/') : '';
}

async function api(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`/api${path}`, opts);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(err.error || 'Request failed');
  }
  return res.json();
}

function sortGroup(items, status) {
  if (status === 'todo') return items;
  const key = status === 'active' ? 'applied_at' : 'replied_at';
  return items.slice().sort((a, b) => {
    if (!a[key] && !b[key]) return 0;
    if (!a[key]) return 1;
    if (!b[key]) return -1;
    return b[key].localeCompare(a[key]);
  });
}

function buildAppCard(app) {
  const item = document.createElement('div');
  item.className = `app-item${app.id === currentAppId ? ' active' : ''}`;
  item.dataset.id = app.id;
  item.draggable = true;

  const dates = [
    app.applied_at ? `投 ${shortDate(app.applied_at)}` : '',
    app.replied_at ? `回 ${shortDate(app.replied_at)}` : '',
    app.status === 'active' && app.applied_at && !app.replied_at ? `已投 ${daysSince(app.applied_at)} 天` : ''
  ].filter(Boolean).join(' · ');
  const staleNote = app.status === 'rejected' && app.auto_rejected
    ? '<div class="app-item-stale">投遞已滿兩週未回覆</div>' : '';

  item.innerHTML = `
    <div class="app-item-company">${escapeHtml(app.company)}</div>
    <div class="app-item-position">${escapeHtml(app.position)}</div>
    ${dates ? `<div class="app-item-dates">${escapeHtml(dates)}</div>` : ''}
    ${staleNote}
  `;
  item.addEventListener('click', () => selectApplication(app.id));
  item.addEventListener('dragstart', (e) => {
    draggingId = app.id;
    item.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', app.id);
  });
  item.addEventListener('dragend', () => {
    draggingId = null;
    item.classList.remove('dragging');
  });
  return item;
}

async function loadApplications() {
  const apps = await api('GET', '/applications');
  STATUSES.forEach(status => {
    const zone = document.querySelector(`.app-group-items[data-status="${status}"]`);
    if (!zone) return;
    const group = sortGroup(apps.filter(a => (a.status || 'todo') === status), status);
    zone.innerHTML = '';
    group.forEach(a => zone.appendChild(buildAppCard(a)));
    zone.closest('.app-group').querySelector('.app-group-count').textContent =
      group.length ? `(${group.length})` : '';
    zone.classList.toggle('is-empty', group.length === 0);
  });
}

async function moveApplication(id, status) {
  const current = await api('GET', `/applications/${id}`);
  if ((current.status || 'todo') === status) return;

  const patch = { status };
  if (status === 'active' && !current.applied_at) patch.applied_at = today();
  if ((status === 'rejected' || status === 'offer') && !current.replied_at) patch.replied_at = today();

  await api('PUT', `/applications/${id}`, patch);

  if (id === currentAppId) {
    if (patch.applied_at) document.getElementById('input-applied-at').value = patch.applied_at;
    if (patch.replied_at) document.getElementById('input-replied-at').value = patch.replied_at;
  }
  await loadApplications();
}

function setupDropZones() {
  document.querySelectorAll('.app-group-items').forEach(zone => {
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      zone.classList.add('drag-over');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', async (e) => {
      e.preventDefault();
      zone.classList.remove('drag-over');
      const id = draggingId || e.dataTransfer.getData('text/plain');
      if (id) await moveApplication(id, zone.dataset.status);
    });
  });
}

async function selectApplication(id) {
  currentAppId = id;
  const app = await api('GET', `/applications/${id}`);
  showForm();
  document.getElementById('input-company').value = app.company || '';
  document.getElementById('input-position').value = app.position || '';
  document.getElementById('input-company-website').value = app.company_website || '';
  document.getElementById('input-job-url').value = app.job_url || '';
  document.getElementById('job-link-status').textContent = '';
  document.getElementById('research-culture').value = app.company_research?.culture || '';
  document.getElementById('research-vision').value = app.company_research?.vision || '';
  document.getElementById('research-news').value = app.company_research?.news || '';
  document.getElementById('research-supplement').value = app.company_research?.manual_supplement || '';
  document.getElementById('input-applied-at').value = app.applied_at || '';
  document.getElementById('input-replied-at').value = app.replied_at || '';
  document.getElementById('input-jd').value = app.jd || '';
  document.getElementById('input-output-lang').value = app.output_language || 'auto';
  document.getElementById('input-resume').value = app.resume_snapshot || resumeBase;
  if (app.analysis) {
    displayResults(app.analysis);
  } else {
    document.getElementById('results').classList.add('hidden');
  }
  document.getElementById('analyze-status').textContent = '';
  await loadApplications();
}

function showForm() {
  document.getElementById('empty-state').classList.add('hidden');
  document.getElementById('app-form').classList.remove('hidden');
}

// force=true：按「重新載入」時用，一律把最新母版寫回輸入框。
// 開頁時用 force=false，避免蓋掉正在編輯的應徵版本。
async function loadBaseResume(force = false) {
  const status = document.getElementById('resume-reload-status');
  try {
    const { content } = await api('GET', '/resume');
    resumeBase = content;
    if (force || !currentAppId) {
      document.getElementById('input-resume').value = content;
    }
    if (status) {
      status.textContent = force ? `已載入最新母版（${content.length} 字）` : '';
      status.classList.remove('error');
    }
    return content;
  } catch (e) {
    console.error('Failed to load resume:', e.message);
    if (status) {
      status.textContent = `載入失敗：${e.message}`;
      status.classList.add('error');
    }
    return null;
  }
}

async function newApplication() {
  // 先抓一次最新母版再建檔。resumeBase 只在開頁／按重新載入／開母版面板時更新，
  // 若母版是在 App 外被改的（直接編輯 data/resume.md），這裡會帶到過期版本。
  await loadBaseResume();
  const app = await api('POST', '/applications', { company: '新公司', position: '新職位' });
  currentAppId = app.id;
  await loadApplications();
  showForm();
  document.getElementById('input-company').value = app.company;
  document.getElementById('input-position').value = app.position;
  document.getElementById('input-company-website').value = '';
  document.getElementById('input-job-url').value = '';
  document.getElementById('job-link-status').textContent = '';
  document.getElementById('research-culture').value = '';
  document.getElementById('research-vision').value = '';
  document.getElementById('research-news').value = '';
  document.getElementById('research-supplement').value = '';
  document.getElementById('input-applied-at').value = '';
  document.getElementById('input-replied-at').value = '';
  document.getElementById('input-jd').value = '';
  document.getElementById('input-output-lang').value = 'auto';
  document.getElementById('input-resume').value = resumeBase;
  document.getElementById('results').classList.add('hidden');
  document.getElementById('analyze-status').textContent = '';
  document.getElementById('input-company').focus();
  document.getElementById('input-company').select();
}

async function saveCurrentApp() {
  if (!currentAppId) return;
  try {
    await api('PUT', `/applications/${currentAppId}`, {
      company: document.getElementById('input-company').value,
      position: document.getElementById('input-position').value,
      company_website: document.getElementById('input-company-website').value,
      job_url: document.getElementById('input-job-url').value,
      jd: document.getElementById('input-jd').value,
      output_language: document.getElementById('input-output-lang').value,
      applied_at: document.getElementById('input-applied-at').value,
      replied_at: document.getElementById('input-replied-at').value,
      resume_snapshot: document.getElementById('input-resume').value,
      company_research: {
        culture: document.getElementById('research-culture').value,
        vision: document.getElementById('research-vision').value,
        news: document.getElementById('research-news').value,
        manual_supplement: document.getElementById('research-supplement').value
      }
    });
    await loadApplications();
  } catch (e) {
    console.error('Save failed:', e.message);
  }
}

// 新增應徵時公司／職位預設是「新公司」「新職位」，視同空白
const PLACEHOLDER_VALUES = ['新公司', '新職位', 'New Company', 'Position'];

async function readJobLink() {
  const url = document.getElementById('input-job-url').value.trim();
  const status = document.getElementById('job-link-status');
  const btn = document.getElementById('btn-job-link');
  if (!url) {
    status.textContent = '請先貼上職缺連結';
    status.classList.add('error');
    return;
  }
  btn.disabled = true;
  btn.textContent = '讀取中...';
  status.textContent = '';
  status.classList.remove('error');
  try {
    const job = await api('POST', '/job-link', { url });
    const filled = [];
    [['input-company', job.company, '公司'], ['input-position', job.position, '職位'], ['input-jd', job.jd, 'JD']]
      .forEach(([elId, value, label]) => {
        const el = document.getElementById(elId);
        const current = el.value.trim();
        if (value && (!current || PLACEHOLDER_VALUES.includes(current))) {
          el.value = value;
          filled.push(label);
        }
      });
    await saveCurrentApp();
    status.textContent = filled.length ? `✓ 已填入：${filled.join('、')}` : '欄位都已有內容，沒有覆蓋';
  } catch (e) {
    status.textContent = '⚠ ' + e.message;
    status.classList.add('error');
  } finally {
    btn.disabled = false;
    btn.textContent = '讀取';
  }
}

async function searchCompany() {
  const company = document.getElementById('input-company').value.trim();
  if (!company || company === '新公司') {
    alert('請先輸入公司名稱');
    return;
  }
  const btn = document.getElementById('btn-research');
  btn.textContent = '搜尋中...';
  btn.disabled = true;
  const errEl = document.getElementById('research-error');
  errEl.classList.remove('visible');
  try {
    const result = await api('POST', '/company-research', { company });
    document.getElementById('research-culture').value = result.culture || '';
    document.getElementById('research-vision').value = result.vision || '';
    document.getElementById('research-news').value = result.news || '';
    await saveCurrentApp();
  } catch (e) {
    errEl.textContent = '⚠ ' + e.message;
    errEl.classList.add('visible');
  } finally {
    btn.textContent = '自動搜尋';
    btn.disabled = false;
  }
}

async function applyBrandColor() {
  const url = document.getElementById('input-company-website').value.trim();
  if (!url) return;
  try {
    const { accent } = await api('POST', '/brand', { url });
    if (accent) document.getElementById('results').style.setProperty('--accent', accent);
  } catch (e) {
    console.error('Brand color fetch failed:', e.message);
  }
}

async function runAnalysis() {
  const resume = document.getElementById('input-resume').value.trim();
  const jd = document.getElementById('input-jd').value.trim();
  if (!resume || !jd) { alert('請填入 JD 和履歷內容'); return; }

  await saveCurrentApp();
  await applyBrandColor();

  const btn = document.getElementById('btn-analyze');
  const status = document.getElementById('analyze-status');
  btn.disabled = true;
  status.textContent = 'AI 分析中，約需 30 秒...';

  try {
    const analysis = await api('POST', '/analyze', {
      resume,
      jd,
      company: document.getElementById('input-company').value,
      position: document.getElementById('input-position').value,
      output_language: document.getElementById('input-output-lang').value,
      company_research: {
        culture: document.getElementById('research-culture').value,
        vision: document.getElementById('research-vision').value,
        news: document.getElementById('research-news').value,
        manual_supplement: document.getElementById('research-supplement').value
      }
    });
    await api('PUT', `/applications/${currentAppId}`, { analysis });
    displayResults(analysis);
    document.dispatchEvent(new CustomEvent('analysis-done'));
    status.textContent = '✓ 分析完成';
    status.classList.remove('error');
    document.getElementById('results').scrollIntoView({ behavior: 'smooth' });
  } catch (e) {
    status.textContent = '⚠ ' + e.message;
    status.classList.add('error');
  } finally {
    btn.disabled = false;
  }
}

// 用跟履歷下方圖例一樣的符號，讓「✗ N 項」對得上是哪幾張卡片
function coverageNote(coverage) {
  if (coverage === 'not_addressed') return '<div class="gap-item-detail"><strong>✗ 履歷無法支撐</strong>（母版沒有這項經歷）</div>';
  if (coverage === 'partial') return '<div class="gap-item-detail"><strong>⚠ 履歷有帶到但偏弱</strong>（履歷上黃色標記處）</div>';
  if (coverage === 'addressed') return '<div class="gap-item-detail"><strong>✓ 已在履歷中說清楚</strong>（履歷上綠色標記處）</div>';
  return '';
}

function displayResults(analysis) {
  document.getElementById('results').classList.remove('hidden');

  const keywordsEl = document.getElementById('result-keywords');
  keywordsEl.innerHTML = (analysis.jd_keywords || []).map(k => `
    <div class="gap-item ${k.master_evidence ? 'match' : 'missing-important'}">
      <div class="gap-item-title">#${escapeHtml(String(k.rank))} ${escapeHtml(k.keyword)}</div>
      ${k.jd_quote ? `<div class="gap-item-detail">📄 JD 原文：${escapeHtml(k.jd_quote)}</div>` : ''}
      <div class="gap-item-detail">${k.master_evidence ? `✅ 你的證據：${escapeHtml(k.master_evidence)}` : '⚠️ 母版缺這項，做過的話請補進母版履歷'}</div>
    </div>
  `).join('') || '<div style="color:var(--muted);font-size:13px;padding:8px 0">（舊的分析沒有這項，重跑分析後會出現）</div>';

  const matchedEl = document.getElementById('result-matched');
  matchedEl.innerHTML = (analysis.gap_report?.matched || []).map(m => `
    <div class="gap-item match">
      <div class="gap-item-title">✅ ${escapeHtml(m.item)}</div>
      <div class="gap-item-detail">${escapeHtml(m.why_valuable)}</div>
    </div>
  `).join('') || '<div style="color:var(--muted);font-size:13px;padding:8px 0">無</div>';

  const badgeClass = { critical: 'badge-critical', important: 'badge-important', 'nice-to-have': 'badge-nice' };
  const badgeLabel = { critical: '關鍵缺口', important: '重要', 'nice-to-have': '加分項' };
  const missingEl = document.getElementById('result-missing');
  missingEl.innerHTML = (analysis.gap_report?.missing || []).map(m => `
    <div class="gap-item missing-${escapeHtml(m.importance)}">
      <div class="gap-item-title">
        ❌ ${escapeHtml(m.item)}
        <span class="badge ${badgeClass[m.importance] || 'badge-nice'}">${badgeLabel[m.importance] || m.importance}</span>
      </div>
      ${coverageNote(m.coverage)}
      <div class="gap-item-detail">${escapeHtml(m.suggestion)}</div>
    </div>
  `).join('') || '<div style="color:var(--muted);font-size:13px;padding:8px 0">無欠缺項目</div>';

  // 切換應徵或重跑分析時，編輯模式要復位——否則會停在上一筆的編輯框，
  // 按下「儲存」就把上一筆的內容寫進這一筆。
  Object.keys(DOC_EDITORS).forEach(id => {
    const cfg = DOC_EDITORS[id];
    document.getElementById(cfg.editor).classList.add('hidden');
    document.getElementById(id).classList.remove('hidden');
    document.getElementById(cfg.btn).textContent = '✏️ 編輯';
    const st = document.getElementById(cfg.status);
    st.textContent = '';
    st.classList.remove('error');
  });

  // 標記用的缺口清單：missing 是重點，matched 也一併帶（讓你看到強項落在哪）
  currentGaps = [
    ...(analysis.gap_report?.missing || []),
    ...(analysis.gap_report?.matched || []).map(m => ({ ...m, coverage: 'addressed' }))
  ];

  setDoc('result-resume', analysis.tailored_resume || '');
  setDoc('result-cover-letter', analysis.cover_letter || '');
}

// 用 CJK 字元佔比判斷文件語言，純前端，不用多打一次 API。
function detectLang(md) {
  const text = String(md || '').replace(/\s+/g, '');
  if (!text) return 'en';
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  return cjk / text.length > 0.15 ? 'zh' : 'en';
}

// 按鈕永遠顯示「按下去會變成什麼語言」。
function updateLocalizeButton() {
  const btn = document.getElementById('btn-localize');
  if (!btn) return;
  const resume = document.getElementById('result-resume').dataset.md;
  const coverLetter = document.getElementById('result-cover-letter').dataset.md;
  if (!resume || !coverLetter) {
    btn.textContent = '切換語言';
    btn.disabled = true;
    return;
  }
  btn.textContent = detectLang(resume) === 'zh' ? '一鍵轉英文' : '一鍵轉中文';
  btn.disabled = false;
}

async function toggleLanguage() {
  const resume = document.getElementById('result-resume').dataset.md;
  const coverLetter = document.getElementById('result-cover-letter').dataset.md;
  if (!resume || !coverLetter) { alert('請先執行分析，產生履歷與求職信'); return; }
  const target = detectLang(resume) === 'zh' ? 'en' : 'zh';
  const btn = document.getElementById('btn-localize');
  const errEl = document.getElementById('localize-error');
  errEl.classList.remove('visible');
  btn.textContent = '轉換中...';
  btn.disabled = true;
  try {
    const result = await api('POST', '/localize', { resume, cover_letter: coverLetter, target });
    if (typeof result.tailored_resume === 'string' && result.tailored_resume.trim() &&
        typeof result.cover_letter === 'string' && result.cover_letter.trim()) {
      setDoc('result-resume', result.tailored_resume);
      setDoc('result-cover-letter', result.cover_letter);
    } else {
      throw new Error('AI 回傳格式不完整，已保留原本內容');
    }
  } catch (e) {
    errEl.textContent = '⚠ ' + e.message;
    errEl.classList.add('visible');
  } finally {
    updateLocalizeButton();
  }
}

// 目前這筆分析的缺口清單，用來在履歷上標記薄弱處。
let currentGaps = [];

// 把 AI 給的 resume_anchor 在渲染後的 HTML 裡找出來並標色。
// ⚠️ 只動 HTML，不動 dataset.md——匯出 Word 讀的是 md，所以匯出檔永遠乾淨。
//    PDF 走瀏覽器列印，由 style.css 的 @media print 把顏色與符號清掉。
function annotateGaps(html, gaps) {
  if (!gaps || !gaps.length) return html;

  // 只標 addressed / partial；not_addressed 沒有 anchor，本來就無處可標。
  const marks = gaps
    .filter(g => g.resume_anchor && String(g.resume_anchor).trim())
    // AI 常把 Markdown 項目符號「- 」一起抄進 anchor，但畫面上的 <li> 沒有這個符號
    .map(g => ({ text: String(g.resume_anchor).trim().replace(/^[-*\u2022]\s+/, ''), cls: g.coverage === 'addressed' ? 'addressed' : 'partial', item: g.item }))
    // 同一句被兩個項目引用時只留第一個（missing 排在前面，偏弱的提醒優先）
    .filter((m, i, all) => all.findIndex(x => x.text === m.text) === i)
    // 長的先標，避免短句先被包起來、長句就找不到了
    .sort((a, b) => b.text.length - a.text.length);

  let out = html;
  let hit = 0;
  for (const m of marks) {
    // AI 偶爾會多打空白或換行，比對時把連續空白都視為等價
    // 畫面上的引號等字元已被 escapeHtml 轉成 &quot; 之類，比對前要先轉成一樣的形式
    const pattern = escapeHtml(m.text)
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\s+/g, '\\s+');
    // 已經標過的區段不再重複標（避免巢狀 <mark>）
    const re = new RegExp(`(?![^<]*>)(${pattern})`, 'i');
    if (!re.test(out)) continue;
    out = out.replace(re,
      `<mark class="gap-mark ${m.cls}" title="${escapeHtml(m.item)}">$1</mark>`);
    hit++;
  }
  annotateGaps.lastHit = hit;
  annotateGaps.lastTotal = marks.length;
  return out;
}

function setDoc(id, md, gaps) {
  const el = document.getElementById(id);
  el.dataset.md = md || '';
  let html = renderMarkdown(md || '');
  if (id === 'result-resume') html = annotateGaps(html, gaps !== undefined ? gaps : currentGaps);
  el.innerHTML = html;
  if (id === 'result-resume') renderGapLegend();
  updateLocalizeButton();
}

// 圖例：告訴你顏色是什麼意思，並列出完全沒被履歷支撐的缺口
function renderGapLegend() {
  const host = document.getElementById('gap-legend');
  if (!host) return;
  const marked = currentGaps.filter(g => g.resume_anchor && String(g.resume_anchor).trim());
  const notAddressed = currentGaps.filter(g => g.coverage === 'not_addressed');
  if (!marked.length && !notAddressed.length) { host.innerHTML = ''; return; }

  const missed = (annotateGaps.lastTotal || 0) - (annotateGaps.lastHit || 0);
  host.innerHTML = [
    '<span class="swatch"><span class="box partial"></span>⚠ 有帶到但偏弱，值得加強</span>',
    '<span class="swatch"><span class="box addressed"></span>✓ 缺口已在履歷中說清楚</span>',
    notAddressed.length
      ? `<span class="miss">✗ ${notAddressed.length} 項履歷無法支撐（見上方缺口清單）</span>` : '',
    missed > 0
      ? `<span class="miss">· ${missed} 處標記對不上（你改過這段文字）</span>` : '',
    '<span>標記不會出現在匯出的 PDF 與 Word</span>'
  ].filter(Boolean).join('');
}

// ── 產出文件的就地編輯 ──────────────────────────────────
// 匯出 Word / PDF 都讀 el.dataset.md，所以只要寫回 dataset.md，匯出就跟著變。
// 編輯後的版本為準：同一家公司不會投第二次，AI 原稿留著沒有意義。
const DOC_EDITORS = {
  'result-resume':       { editor: 'edit-result-resume',       status: 'resume-edit-status', btn: 'btn-edit-resume', field: 'tailored_resume' },
  'result-cover-letter': { editor: 'edit-result-cover-letter', status: 'cover-edit-status',  btn: 'btn-edit-cover',  field: 'cover_letter' }
};

function isEditing(targetId) {
  return !document.getElementById(DOC_EDITORS[targetId].editor).classList.contains('hidden');
}

function enterEdit(targetId) {
  const cfg = DOC_EDITORS[targetId];
  const view = document.getElementById(targetId);
  const editor = document.getElementById(cfg.editor);
  editor.value = view.dataset.md || '';
  view.classList.add('hidden');
  editor.classList.remove('hidden');
  document.getElementById(cfg.btn).textContent = '💾 儲存';
  document.getElementById(cfg.status).textContent = 'Markdown 編輯中：## 標題、- 項目、**粗體**';
  document.getElementById(cfg.status).classList.remove('error');
  editor.focus();
}

async function saveEdit(targetId) {
  const cfg = DOC_EDITORS[targetId];
  const view = document.getElementById(targetId);
  const editor = document.getElementById(cfg.editor);
  const status = document.getElementById(cfg.status);
  const md = editor.value;

  setDoc(targetId, md);                       // 寫回 dataset.md 並重新渲染
  editor.classList.add('hidden');
  view.classList.remove('hidden');
  document.getElementById(cfg.btn).textContent = '✏️ 編輯';

  if (!currentAppId) {                        // 沒有應徵可存就只留在畫面上
    status.textContent = '已套用（未存檔：沒有選中的應徵）';
    status.classList.add('error');
    return;
  }
  try {
    // 只動這一個欄位，其餘 analysis 內容原樣送回，避免覆蓋缺口報告等資料
    const app = await api('GET', `/applications/${currentAppId}`);
    const analysis = { ...(app.analysis || {}), [cfg.field]: md };
    await api('PUT', `/applications/${currentAppId}`, { analysis });
    status.textContent = `已儲存（${md.length} 字）`;
    status.classList.remove('error');
  } catch (e) {
    status.textContent = `儲存失敗：${e.message}`;
    status.classList.add('error');
  }
}

function toggleDocEdit(targetId) {
  return isEditing(targetId) ? saveEdit(targetId) : enterEdit(targetId);
}

// ── 匯出 PDF 前的拼字／文法檢查（CLA-27）──────────────────
const PROOFREAD_DOCS = { resume: 'result-resume', cover_letter: 'result-cover-letter' };
const PROOFREAD_LABEL = { resume: '履歷', cover_letter: 'Cover Letter' };
let proofreadIssues = [];

// 每項只換掉第一個出現處；用函式當替換值，避免建議裡的 $ 被當成特殊符號
function applyProofreadFixes(md, issues, checked) {
  const out = { ...md };
  issues.forEach((issue, i) => {
    if (!checked[i]) return;
    out[issue.doc] = String(out[issue.doc] || '').replace(issue.original, () => issue.suggestion);
  });
  return out;
}

function closeProofread() {
  document.getElementById('proofread-panel').classList.add('hidden');
}

const A4_HEIGHT_MM = 297;

// 量客製履歷印出來有多高：把 style.css 裡 @media print 的規則直接套上去、寬度設成 A4 列印寬，
// 量完立刻還原。同一段同步程式裡做完，畫面來不及重畫，使用者看不到閃動；也不用另外抄一份列印樣式。
function resumePrintHeightMm() {
  const printRules = [...document.styleSheets]
    .flatMap(sheet => { try { return [...sheet.cssRules]; } catch { return []; } })
    .filter(rule => rule instanceof CSSMediaRule && rule.media.mediaText.includes('print'))
    .flatMap(rule => [...rule.cssRules].map(r => r.cssText));
  const style = document.createElement('style');
  style.textContent = printRules.join('\n');
  const resume = document.getElementById('result-resume');
  const prevWidth = resume.style.width;
  document.head.appendChild(style);
  // A4 寬 210mm = 793.7px，但 Chrome 列印實際排版用 794px；差 0.3px 就會讓貼邊的那行多折一行
  resume.style.width = '794px';
  const mm = resume.getBoundingClientRect().height * 25.4 / 96;
  resume.style.width = prevWidth;
  style.remove();
  return mm;
}

async function proofreadThenPrint() {
  // 還在編輯框裡的修改要先存，不然檢查和列印的都是舊版
  for (const id of Object.keys(DOC_EDITORS)) if (isEditing(id)) await saveEdit(id);

  // 差一行就會多出一頁，而且要到列印預覽才發現。先量，超過就讓使用者決定
  if (document.getElementById('result-resume').dataset.md) {
    const height = resumePrintHeightMm();
    if (height > A4_HEIGHT_MM) {
      const over = Math.ceil(height - A4_HEIGHT_MM);
      const go = confirm(`履歷印出來約 ${Math.round(height)} mm，超過一頁 A4（${A4_HEIGHT_MM} mm）約 ${over} mm，會分成兩頁。\n\n大約再刪 ${Math.ceil(over / 5)} 行就能回到一頁。\n要回去修改按「取消」，仍要匯出按「確定」。`);
      if (!go) return;
    }
  }

  const md = {};
  for (const [doc, id] of Object.entries(PROOFREAD_DOCS)) md[doc] = document.getElementById(id).dataset.md || '';
  if (!md.resume.trim() && !md.cover_letter.trim()) { window.print(); return; }

  const btn = document.getElementById('btn-print');
  const label = btn.textContent;
  btn.textContent = '檢查拼字中…';
  btn.disabled = true;
  const errEl = document.getElementById('proofread-error');
  errEl.classList.remove('visible');
  try {
    const { issues } = await api('POST', '/proofread', md);
    proofreadIssues = issues || [];
    if (!proofreadIssues.length) { window.print(); return; }
    document.getElementById('proofread-title').textContent = `匯出前檢查：找到 ${proofreadIssues.length} 處拼字或文法問題`;
    document.getElementById('proofread-list').innerHTML = proofreadIssues.map((it, i) => `
      <label class="proofread-item">
        <input type="checkbox" data-i="${i}" checked>
        <div>
          <div class="proofread-meta">${PROOFREAD_LABEL[it.doc]} · ${it.type === 'spelling' ? '拼字' : '文法'}${it.reason ? ' · ' + escapeHtml(it.reason) : ''}</div>
          <span class="proofread-from">${escapeHtml(it.original)}</span> → <span class="proofread-to">${escapeHtml(it.suggestion)}</span>
        </div>
      </label>`).join('');
    document.getElementById('btn-proofread-apply').disabled = false;
  } catch (e) {
    proofreadIssues = [];
    document.getElementById('proofread-title').textContent = '匯出前檢查';
    document.getElementById('proofread-list').innerHTML = '';
    errEl.textContent = `${e.message}`;
    errEl.classList.add('visible');
    document.getElementById('btn-proofread-apply').disabled = true;
  } finally {
    btn.textContent = label;
    btn.disabled = false;
  }
  document.getElementById('proofread-panel').classList.remove('hidden');
}

async function applyProofreadAndPrint() {
  const checked = [...document.querySelectorAll('#proofread-list input[type=checkbox]')]
    .map(cb => cb.checked);
  const before = {};
  for (const [doc, id] of Object.entries(PROOFREAD_DOCS)) before[doc] = document.getElementById(id).dataset.md || '';
  const after = applyProofreadFixes(before, proofreadIssues, checked);

  const changed = Object.keys(PROOFREAD_DOCS).filter(doc => after[doc] !== before[doc]);
  for (const doc of changed) setDoc(PROOFREAD_DOCS[doc], after[doc]);
  if (changed.length && currentAppId) {
    try {
      // 只動被修正的欄位，其餘 analysis 原樣送回
      const app = await api('GET', `/applications/${currentAppId}`);
      const analysis = { ...(app.analysis || {}) };
      for (const doc of changed) analysis[DOC_EDITORS[PROOFREAD_DOCS[doc]].field] = after[doc];
      await api('PUT', `/applications/${currentAppId}`, { analysis });
    } catch (e) {
      const errEl = document.getElementById('proofread-error');
      errEl.textContent = `修正已套用在畫面上，但存檔失敗：${e.message}`;
      errEl.classList.add('visible');
      return;
    }
  }
  closeProofread();
  window.print();
}

async function exportWord(elementId, label) {
  const el = document.getElementById(elementId);
  const markdown = el.dataset.md;
  if (!markdown || !markdown.trim()) { alert('請先執行分析，產生內容後再匯出'); return; }

  const accent = (getComputedStyle(document.getElementById('results'))
    .getPropertyValue('--accent') || '#1e3a5f').trim() || '#1e3a5f';
  const company = (document.getElementById('input-company').value || 'Company').trim();
  const position = (document.getElementById('input-position').value || '').trim();
  const base = [company, position, label].filter(Boolean).join('_')
    .replace(/[^\w一-龥-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || label;

  try {
    const res = await fetch('/api/docx', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markdown, filename: base, accent })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || '匯出失敗');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}.docx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (e) {
    alert('匯出 Word 失敗：' + e.message);
  }
}

async function deleteApplication() {
  if (!currentAppId) return;
  const company = document.getElementById('input-company').value;
  if (!confirm(`確定要刪除「${company}」這筆應徵紀錄嗎？`)) return;
  await api('DELETE', `/applications/${currentAppId}`);
  currentAppId = null;
  document.getElementById('app-form').classList.add('hidden');
  document.getElementById('empty-state').classList.remove('hidden');
  await loadApplications();
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const COMPACT_SECTION = /skill|education|certif|技能|專長|學歷|教育|證照|認證/i;
// 列印時半欄約容得下 45 個英文字元，超過就讓它獨佔一行，避免擠成兩行反而更佔高度
const COMPACT_ITEM_MAX = 45;

function renderMarkdown(md) {
  const inline = s => escapeHtml(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const lines = String(md || '').split('\n');
  let html = '';
  let inList = false;
  // Skills / Education 每項都很短，接成一段排滿整行，省下的高度留給工作經歷
  let compact = false;
  const closeList = () => { if (inList) { html += '</ul>'; inList = false; } };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (/^#\s+/.test(line)) { closeList(); html += `<h1 class="r-name">${inline(line.replace(/^#\s+/, ''))}</h1>`; }
    else if (/^##\s+/.test(line)) { closeList(); compact = COMPACT_SECTION.test(line); html += `<h2 class="r-section">${inline(line.replace(/^##\s+/, ''))}</h2>`; }
    else if (/^###\s+/.test(line)) { closeList(); html += `<h3 class="r-role">${inline(line.replace(/^###\s+/, ''))}</h3>`; }
    else if (/^[-*•]\s+/.test(line)) { if (!inList) { html += `<ul class="r-bullets${compact ? ' r-inline' : ''}">`; inList = true; } const text = line.replace(/^[-*•]\s+/, ''); const item = inline(text); html += compact ? `<li${text.length > COMPACT_ITEM_MAX ? ' class="r-wide"' : ''}>${item.replace(/^([^:<]{2,40}):/, '<strong>$1:</strong>')}</li>` : `<li>${item}</li>`; }
    else if (/^---+$/.test(line)) { closeList(); html += '<hr class="r-rule" />'; }
    else if (line.trim() === '' || /^[-*•]$/.test(line.trim())) { closeList(); }
    else { closeList(); html += `<p class="r-line">${inline(line)}</p>`; }
  }
  closeList();
  return html;
}

async function openMasterResume() {
  const panel = document.getElementById('master-resume-panel');
  const text = document.getElementById('master-resume-text');
  const error = document.getElementById('master-resume-error');
  error.classList.remove('visible');
  document.getElementById('master-resume-status').textContent = '';
  panel.classList.remove('hidden');
  try {
    const { content } = await api('GET', '/resume');
    resumeBase = content;
    text.value = content;
    text.focus();
    loadHealth();
    populateHealthTargets();
  } catch (e) {
    error.textContent = `載入失敗：${e.message}`;
    error.classList.add('visible');
  }
}

async function saveMasterResume() {
  const content = document.getElementById('master-resume-text').value;
  const status = document.getElementById('master-resume-status');
  const error = document.getElementById('master-resume-error');
  const btn = document.getElementById('btn-master-save');
  error.classList.remove('visible');
  if (!content.trim()) {
    error.textContent = '履歷內容不能是空的';
    error.classList.add('visible');
    return;
  }
  btn.disabled = true;
  status.textContent = '儲存中...';
  try {
    const { backup } = await api('PUT', '/resume', { content });
    resumeBase = content;
    status.textContent = backup ? `已儲存（備份：${backup}）` : '已儲存';
  } catch (e) {
    status.textContent = '';
    error.textContent = `儲存失敗：${e.message}`;
    error.classList.add('visible');
  } finally {
    btn.disabled = false;
  }
}

async function openRules() {
  const error = document.getElementById('rules-error');
  error.classList.remove('visible');
  document.getElementById('rules-status').textContent = '';
  document.getElementById('rules-panel').classList.remove('hidden');
  try {
    const { content, sections } = await api('GET', '/rules');
    document.getElementById('rules-sections').innerHTML = sections
      .map(s => `<li><code>## ${escapeHtml(s.heading)}</code> ${escapeHtml(s.zh)}</li>`).join('');
    document.getElementById('rules-text').value = content;
  } catch (e) {
    error.textContent = `載入失敗：${e.message}`;
    error.classList.add('visible');
  }
}

async function saveRules() {
  const content = document.getElementById('rules-text').value;
  const status = document.getElementById('rules-status');
  const error = document.getElementById('rules-error');
  error.classList.remove('visible');
  if (!content.trim()) {
    error.textContent = '分析規則不能是空的';
    error.classList.add('visible');
    return;
  }
  try {
    const { backup } = await api('PUT', '/rules', { content });
    status.textContent = backup ? `已儲存（備份：${backup}）` : '已儲存';
  } catch (e) {
    error.textContent = `儲存失敗：${e.message}`;
    error.classList.add('visible');
  }
}

async function resetRules() {
  if (!confirm('確定要還原成預設規則？目前內容會先備份。')) return;
  try {
    const { content } = await api('POST', '/rules/reset');
    document.getElementById('rules-text').value = content;
    document.getElementById('rules-status').textContent = '已還原預設';
  } catch (e) {
    const error = document.getElementById('rules-error');
    error.textContent = `還原失敗：${e.message}`;
    error.classList.add('visible');
  }
}

const SCORE_LABELS = {
  overall: '整體',
  jd_match: '職缺匹配度',
  first_impression: '第一眼吸引力',
  evidence_strength: '成果證據強度',
  ats: 'ATS 匹配度'
};

function healthList(items) {
  if (!Array.isArray(items) || !items.length) return '<p class="h-empty">（無）</p>';
  return `<ul class="h-list">${items.map(i => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`;
}

function healthTable(headers, rows) {
  if (!Array.isArray(rows) || !rows.length) return '<p class="h-empty">（無）</p>';
  const head = headers.map(h => `<th>${escapeHtml(h[0])}</th>`).join('');
  const body = rows.map(r =>
    `<tr>${headers.map(h => `<td>${escapeHtml(r[h[1]])}</td>`).join('')}</tr>`
  ).join('');
  return `<table class="h-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function healthSection(title, inner) {
  return `<details class="h-section"><summary>${escapeHtml(title)}</summary><div class="h-body">${inner}</div></details>`;
}

function renderHealthScores(data) {
  const prev = data.previous;
  const sameTarget = prev && prev.target
    && prev.target.company === data.target.company
    && prev.target.position === data.target.position;

  const cards = Object.keys(SCORE_LABELS).map(key => {
    const now = data.scores?.[key];
    const before = sameTarget ? prev.scores?.[key] : undefined;
    let delta = '';
    if (typeof now === 'number' && typeof before === 'number' && now !== before) {
      const up = now > before;
      delta = `<span class="h-delta ${up ? 'up' : 'down'}">${before} → ${now}</span>`;
    }
    return `<div class="h-score">
      <div class="h-score-label">${escapeHtml(SCORE_LABELS[key])}</div>
      <div class="h-score-value">${typeof now === 'number' ? now : '—'}</div>
      ${delta}
    </div>`;
  }).join('');

  let note = '';
  if (prev && !sameTarget) {
    const who = [prev.target?.company, prev.target?.position].filter(Boolean).join(' — ') || '另一個職缺';
    note = `<p class="h-note">上次是對「${escapeHtml(who)}」健檢，JD 要求不同，分數不可直接比較。</p>`;
  }
  return `<div class="h-scores">${cards}</div>${note}`;
}

function renderHealth(data) {
  const box = document.getElementById('health-result');
  const lastRun = document.getElementById('health-last-run');

  if (!data || !data.report) {
    box.innerHTML = '';
    lastRun.textContent = '尚未健檢過';
    return;
  }

  const r = data.report;
  const when = (data.checked_at || '').slice(5, 16).replace('T', ' ');
  const who = [data.target?.company, data.target?.position].filter(Boolean).join(' — ');
  lastRun.textContent = `上次健檢：${when}${who ? ` 對 ${who}` : ''}`;

  const fi = r.first_impression || {};
  const jd = r.jd_breakdown || {};

  box.innerHTML = `
    ${renderHealthScores(data)}
    <div class="h-collect">
      <div class="h-collect-title">📋 需要補充的資料</div>
      ${healthList(r.data_to_collect)}
    </div>
    ${healthSection('HR 第一眼判斷', `
      <p><strong>定位：</strong>${escapeHtml(fi.positioning)}</p>
      <p><strong>Seniority：</strong>${escapeHtml(fi.seniority_clarity)}</p>
      <p><strong>最強優勢：</strong>${escapeHtml(fi.top_strength)}</p>
      <p><strong>最大扣分點：</strong>${escapeHtml(fi.biggest_blocker)}</p>
      <p><strong>HR 仍會問：</strong></p>${healthList(fi.open_questions)}`)}
    ${healthSection('JD 拆解', `
      <p><strong>Must-have</strong></p>${healthList(jd.must_have)}
      <p><strong>Strongly preferred</strong></p>${healthList(jd.strongly_preferred)}
      <p><strong>Nice-to-have</strong></p>${healthList(jd.nice_to_have)}
      <p><strong>隱性需求</strong></p>${healthList(jd.implicit)}
      <p><strong>HR 最先找的 5 項證據</strong></p>${healthList(jd.hr_looks_for)}`)}
    ${healthSection('證據缺口', healthTable(
      [['JD 要求', 'jd_requirement'], ['母版有什麼', 'resume_evidence'], ['強度', 'strength'], ['問題', 'problem'], ['建議', 'suggestion']],
      r.evidence_gaps))}
    ${healthSection('內容取捨', healthTable(
      [['段落', 'section'], ['處置', 'action'], ['原因', 'reason']],
      r.content_triage))}
    ${healthSection('被埋沒的價值', healthList(r.hidden_value))}
    ${healthSection('最弱的 5 條 Bullet', (r.weak_bullets || []).map(b => `
      <div class="h-bullet">
        <p class="h-bullet-orig">${escapeHtml(b.original)}</p>
        <p><strong>為何弱：</strong>${escapeHtml(b.why_weak)}</p>
        <p><strong>HR 會問：</strong>${escapeHtml(b.hr_question)}</p>
        <p><strong>缺什麼：</strong>${escapeHtml(b.missing_evidence)}</p>
        <p><strong>可改成：</strong>${escapeHtml(b.rewrite)}</p>
      </div>`).join('') || '<p class="h-empty">（無）</p>')}
    ${healthSection('ATS 關鍵字', healthTable(
      [['關鍵字', 'keyword'], ['狀態', 'status'], ['說明', 'note']],
      r.ats_keywords))}
  `;
}

async function loadHealth() {
  try {
    renderHealth(await api('GET', '/health'));
  } catch (e) {
    document.getElementById('health-last-run').textContent = '';
  }
}

// 母版面板是蓋滿整個視窗的遮罩，左側看板被蓋住，面板裡選不到應徵。
// 健檢需要一份 JD，所以把「要比對哪一筆」做成面板自己的下拉選單。
// 這個選擇只影響健檢，不動 currentAppId——主畫面正在編輯的那筆不該被面板換掉。
async function populateHealthTargets() {
  const select = document.getElementById('health-target');
  const btn = document.getElementById('btn-health-check');
  const previous = select.value;
  let apps = [];
  try {
    apps = (await api('GET', '/applications')).filter(a => a.has_jd);
  } catch (e) {
    apps = [];
  }
  select.innerHTML = '';
  if (!apps.length) {
    select.appendChild(new Option('沒有含 JD 的應徵', ''));
    select.disabled = true;
    btn.disabled = true;
    return;
  }
  apps.forEach(a => {
    const label = [a.company, a.position].filter(Boolean).join(' — ') || a.id;
    select.appendChild(new Option(label, a.id));
  });
  select.disabled = false;
  btn.disabled = false;
  // 開面板前選了哪一筆就預設比對哪一筆，省掉重新找的動作
  const preferred = [currentAppId, previous].find(id => apps.some(a => a.id === id));
  select.value = preferred || apps[0].id;
}

async function runHealthCheck() {
  const btn = document.getElementById('btn-health-check');
  const error = document.getElementById('master-resume-error');
  const status = document.getElementById('master-resume-status');
  error.classList.remove('visible');

  const targetId = document.getElementById('health-target').value;
  if (!targetId) {
    error.textContent = '沒有任何含 JD 的應徵可比對，請先在應徵紀錄貼上 JD。';
    error.classList.add('visible');
    return;
  }
  if (document.getElementById('master-resume-text').value !== resumeBase) {
    error.textContent = '母版有未儲存的修改，請先按「儲存」再健檢——分數要對應到確定的版本才有比較意義。';
    error.classList.add('visible');
    return;
  }

  btn.disabled = true;
  btn.textContent = '健檢中...';
  status.textContent = '';
  try {
    // 列表沒有 JD 全文，送出前才抓選中那一筆的完整內容
    const target = await api('GET', `/applications/${targetId}`);
    renderHealth(await api('POST', '/health', {
      jd: target.jd,
      company: target.company,
      position: target.position
    }));
  } catch (e) {
    error.textContent = `健檢失敗：${e.message}`;
    error.classList.add('visible');
  } finally {
    btn.disabled = false;
    btn.textContent = '🩺 健檢';
  }
}

// Auto-save on blur for all form fields
['input-company', 'input-position', 'input-company-website', 'input-job-url', 'input-jd', 'input-resume',
 'input-applied-at', 'input-replied-at',
 'research-culture', 'research-vision', 'research-news', 'research-supplement'
].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('blur', saveCurrentApp);
});
document.getElementById('input-company-website').addEventListener('blur', applyBrandColor);

// Button event listeners
document.getElementById('btn-new').addEventListener('click', newApplication);
renderSidebarCalendar();
// 開著過夜時，今天的標示跟著換日
setInterval(renderSidebarCalendar, 60 * 60 * 1000);
document.getElementById('btn-research').addEventListener('click', searchCompany);
document.getElementById('btn-job-link').addEventListener('click', readJobLink);
document.getElementById('btn-analyze').addEventListener('click', runAnalysis);
document.getElementById('btn-delete').addEventListener('click', deleteApplication);
document.getElementById('btn-reload-resume').addEventListener('click', () => loadBaseResume(true));
async function openSignature() {
  const panel = document.getElementById('signature-panel');
  const text = document.getElementById('signature-text');
  const error = document.getElementById('signature-error');
  error.classList.remove('visible');
  document.getElementById('signature-status').textContent = '';
  panel.classList.remove('hidden');
  try {
    const { content } = await api('GET', '/signature');
    text.value = content;
    text.focus();
  } catch (e) {
    error.textContent = `載入失敗：${e.message}`;
    error.classList.add('visible');
  }
}

async function saveSignature() {
  const content = document.getElementById('signature-text').value;
  const status = document.getElementById('signature-status');
  const error = document.getElementById('signature-error');
  const btn = document.getElementById('btn-signature-save');
  error.classList.remove('visible');
  if (!content.trim()) {
    error.textContent = '簽名檔內容不能是空的';
    error.classList.add('visible');
    return;
  }
  btn.disabled = true;
  status.textContent = '儲存中...';
  try {
    await api('PUT', '/signature', { content });
    status.textContent = '已儲存';
  } catch (e) {
    status.textContent = '';
    error.textContent = `儲存失敗：${e.message}`;
    error.classList.add('visible');
  } finally {
    btn.disabled = false;
  }
}

async function copySignature() {
  const content = document.getElementById('signature-text').value;
  const btn = document.getElementById('btn-signature-copy');
  const error = document.getElementById('signature-error');
  error.classList.remove('visible');
  if (!content.trim()) {
    error.textContent = '簽名檔是空的，沒有東西可以複製';
    error.classList.add('visible');
    return;
  }
  try {
    await navigator.clipboard.writeText(content);
    btn.textContent = '✓ 已複製';
    setTimeout(() => { btn.textContent = '📋 複製'; }, 1500);
  } catch (e) {
    error.textContent = '複製失敗，請手動全選複製';
    error.classList.add('visible');
  }
}

document.getElementById('btn-master-resume').addEventListener('click', openMasterResume);
document.getElementById('btn-master-save').addEventListener('click', saveMasterResume);
document.getElementById('btn-health-check').addEventListener('click', runHealthCheck);
document.getElementById('btn-master-close').addEventListener('click', () => {
  document.getElementById('master-resume-panel').classList.add('hidden');
});
document.getElementById('btn-ai-settings').addEventListener('click', () => {
  document.getElementById('ai-settings-panel').classList.remove('hidden');
  renderAiSettingsForm(document.getElementById('ai-settings-form'));
});
document.getElementById('btn-ai-settings-close').addEventListener('click', () => {
  document.getElementById('ai-settings-panel').classList.add('hidden');
});
document.getElementById('btn-rules').addEventListener('click', openRules);
document.getElementById('btn-rules-save').addEventListener('click', saveRules);
document.getElementById('btn-rules-reset').addEventListener('click', resetRules);
document.getElementById('btn-rules-close').addEventListener('click', () => {
  document.getElementById('rules-panel').classList.add('hidden');
});
document.getElementById('btn-signature').addEventListener('click', openSignature);
document.getElementById('btn-signature-save').addEventListener('click', saveSignature);
document.getElementById('btn-signature-copy').addEventListener('click', copySignature);
document.getElementById('btn-signature-close').addEventListener('click', () => {
  document.getElementById('signature-panel').classList.add('hidden');
});
// 瀏覽器「另存為 PDF」的預設檔名取自 document.title，列印前後暫時換掉再還原。
let titleBeforePrint = document.title;
window.addEventListener('beforeprint', () => {
  titleBeforePrint = document.title;
  document.title = pdfFileTitle(
    document.getElementById('result-resume').dataset.md || resumeBase,
    document.getElementById('input-company').value,
    document.getElementById('input-position').value
  );
});
window.addEventListener('afterprint', () => {
  document.title = titleBeforePrint;
});

document.getElementById('btn-print').addEventListener('click', proofreadThenPrint);
document.getElementById('btn-proofread-apply').addEventListener('click', applyProofreadAndPrint);
document.getElementById('btn-proofread-skip').addEventListener('click', () => { closeProofread(); window.print(); });
document.getElementById('btn-proofread-cancel').addEventListener('click', closeProofread);
document.getElementById('btn-localize').addEventListener('click', toggleLanguage);
document.getElementById('btn-word-resume').addEventListener('click', () => exportWord('result-resume', 'Resume'));
document.getElementById('btn-word-cover').addEventListener('click', () => exportWord('result-cover-letter', 'CoverLetter'));
document.getElementById('btn-edit-resume').addEventListener('click', () => toggleDocEdit('result-resume'));
document.getElementById('btn-edit-cover').addEventListener('click', () => toggleDocEdit('result-cover-letter'));

// Initialize
document.getElementById('btn-onboarding-later').addEventListener('click', closeOnboarding);

setupDropZones();
loadBaseResume();
loadApplications();
setupTour();
startOnboardingIfNeeded();
