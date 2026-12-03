const ONBOARDING_TITLES = ['設定 AI 服務', '貼上你的母版履歷', '認識分析規則', '貼上職缺網址', '開始分析'];

function onboardingSteps({ hasKey, hasResume, rulesSeen }) {
  const done = [Boolean(hasKey), Boolean(hasResume), Boolean(rulesSeen), false, false];
  const current = done.indexOf(false);
  return { done, current };
}

function shouldOpenOnboarding({ hasKey, hasResume, rulesSeen, hasApplication }) {
  return !(hasKey && hasResume && rulesSeen && hasApplication);
}

const onboarding = { step: 0, done: [], job: { url: '', company: '', position: '', jd: '' } };

async function onboardingFetch(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || '請求失敗'), { status: res.status });
  return data;
}

async function onboardingState() {
  const settings = await onboardingFetch('/api/settings');
  let resume = '';
  try {
    resume = (await onboardingFetch('/api/resume')).content || '';
  } catch { /* 第一次使用還沒有母版履歷 */ }
  const apps = await onboardingFetch('/api/applications').catch(() => []);
  return {
    settings,
    resume,
    hasKey: settings.hasKey,
    hasResume: Boolean(resume.trim()),
    rulesSeen: settings.onboarding.rulesSeen,
    hasApplication: apps.length > 0
  };
}

async function startOnboardingIfNeeded() {
  try {
    const state = await onboardingState();
    if (!shouldOpenOnboarding(state)) return;
    openOnboarding(state);
  } catch (e) {
    console.error('onboarding check failed:', e.message);
  }
}

async function openOnboarding(state) {
  const s = state || await onboardingState();
  const { done, current } = onboardingSteps(s);
  onboarding.done = done;
  onboarding.step = current;
  onboarding.resume = s.resume;
  onboarding.job = { url: '', company: '', position: '', jd: '' };
  document.getElementById('onboarding-modal').classList.remove('hidden');
  renderOnboarding();
}

function closeOnboarding() {
  document.getElementById('onboarding-modal').classList.add('hidden');
}

function goToStep(i) {
  onboarding.step = i;
  renderOnboarding();
}

function completeStep(i) {
  onboarding.done[i] = true;
  goToStep(Math.min(i + 1, ONBOARDING_TITLES.length - 1));
}

function renderOnboarding() {
  const furthest = Math.max(onboarding.step, onboarding.done.lastIndexOf(true) + 1);
  const list = document.getElementById('onboarding-steps');
  list.innerHTML = ONBOARDING_TITLES.map((t, i) => {
    const cls = [onboarding.done[i] ? 'done' : '', i === onboarding.step ? 'current' : '', i <= furthest ? 'reachable' : ''].join(' ');
    return `<li class="${cls}" data-step="${i}">${onboarding.done[i] ? '✅' : `${i + 1}.`} ${t}</li>`;
  }).join('');
  list.querySelectorAll('li.reachable').forEach(li => li.addEventListener('click', () => goToStep(Number(li.dataset.step))));

  const body = document.getElementById('onboarding-body');
  const next = document.getElementById('btn-onboarding-next');
  next.disabled = false;
  next.onclick = null;
  body.innerHTML = `<h3>${onboarding.step + 1}. ${ONBOARDING_TITLES[onboarding.step]}</h3><div class="onboarding-content"></div>`;
  const content = body.querySelector('.onboarding-content');
  [renderStepAi, renderStepResume, renderStepRules, renderStepJob, renderStepAnalyze][onboarding.step](content, next);
}

function renderStepAi(content, next) {
  next.textContent = '下一步';
  next.disabled = !onboarding.done[0];
  next.onclick = () => completeStep(0);
  const form = document.createElement('div');
  form.className = 'ai-settings-form';
  content.appendChild(form);
  renderAiSettingsForm(form, { onSaved: () => completeStep(0) });
}

function renderStepResume(content, next) {
  content.innerHTML = `
    <p class="onboarding-hint">母版履歷是所有客製履歷的素材庫：把你所有經歷、成果、技能都寫進來，寫得越完整，AI 越不會亂編。格式用 Markdown——就是用 # 當標題、- 當項目符號的純文字寫法。</p>
    <p class="onboarding-hint"><a href="#" class="onboarding-example hidden">看範本格式 ▾</a></p>
    <pre class="onboarding-example-box hidden"></pre>
    <textarea class="onboarding-resume" rows="14" spellcheck="false" placeholder="# 你的名字&#10;&#10;## Work Experience&#10;### 職稱 — 公司 | 2020 Jan – 2024 Dec&#10;- 做了什麼、成果是什麼"></textarea>
    <span class="status-text onboarding-status"></span>`;
  const textarea = content.querySelector('.onboarding-resume');
  textarea.value = onboarding.resume || '';
  const exampleLink = content.querySelector('.onboarding-example');
  const exampleBox = content.querySelector('.onboarding-example-box');
  onboardingFetch('/api/resume/example').then(({ content: example }) => {
    exampleBox.textContent = example;
    exampleLink.classList.remove('hidden');
  }).catch(() => {});
  exampleLink.addEventListener('click', (e) => {
    e.preventDefault();
    exampleBox.classList.toggle('hidden');
  });

  next.textContent = '儲存並下一步';
  const sync = () => { next.disabled = !textarea.value.trim(); };
  textarea.addEventListener('input', sync);
  sync();
  next.onclick = async () => {
    const status = content.querySelector('.onboarding-status');
    try {
      await onboardingFetch('/api/resume', { method: 'PUT', body: { content: textarea.value } });
      onboarding.resume = textarea.value;
      if (typeof loadBaseResume === 'function') loadBaseResume();
      completeStep(1);
    } catch (e) {
      status.textContent = `⚠ 儲存失敗：${e.message}`;
      status.classList.add('error');
    }
  };
}

async function renderStepRules(content, next) {
  content.innerHTML = `
    <p class="onboarding-hint">AI 幫你改履歷時，會遵守下面 4 條規則。現在先用預設就好，之後想調整，可以從左側欄「📐 分析規則」修改。</p>
    <ul class="rules-sections onboarding-rules"></ul>`;
  next.textContent = '用預設規則，下一步';
  next.onclick = async () => {
    await onboardingFetch('/api/settings/onboarding', { method: 'PUT', body: { rulesSeen: true } });
    completeStep(2);
  };
  try {
    const { sections } = await onboardingFetch('/api/rules');
    content.querySelector('.onboarding-rules').innerHTML = sections.map(s => `<li>${s.zh}</li>`).join('');
  } catch { /* 說明清單載不到不影響下一步 */ }
}

function renderStepJob(content, next) {
  const job = onboarding.job;
  content.innerHTML = `
    <p class="onboarding-hint">貼上 LinkedIn 或 104 的職缺網址，按「讀取」會自動抓公司、職位和職缺內容（JD）。</p>
    <div class="onboarding-row">
      <input type="url" class="input-field onboarding-url" placeholder="https://www.linkedin.com/jobs/view/...">
      <button type="button" class="btn-secondary onboarding-read">讀取</button>
    </div>
    <p class="status-text onboarding-status"></p>
    <p class="onboarding-hint"><a href="#" class="onboarding-manual">或手動貼上職缺內容 ▾</a></p>
    <div class="onboarding-manual-fields hidden">
      <input type="text" class="input-field onboarding-company" placeholder="公司">
      <input type="text" class="input-field onboarding-position" placeholder="職位">
      <textarea class="onboarding-jd" rows="8" placeholder="職缺內容（JD）"></textarea>
    </div>`;
  const q = (sel) => content.querySelector(sel);
  const fields = q('.onboarding-manual-fields');
  q('.onboarding-url').value = job.url;
  q('.onboarding-company').value = job.company;
  q('.onboarding-position').value = job.position;
  q('.onboarding-jd').value = job.jd;
  if (job.jd) fields.classList.remove('hidden');

  const sync = () => {
    job.url = q('.onboarding-url').value.trim();
    job.company = q('.onboarding-company').value.trim();
    job.position = q('.onboarding-position').value.trim();
    job.jd = q('.onboarding-jd').value.trim();
    next.disabled = !job.jd;
  };
  content.querySelectorAll('input, textarea').forEach(el => el.addEventListener('input', sync));
  q('.onboarding-manual').addEventListener('click', (e) => {
    e.preventDefault();
    fields.classList.toggle('hidden');
  });
  q('.onboarding-read').addEventListener('click', async () => {
    const status = q('.onboarding-status');
    sync();
    if (!job.url) {
      status.textContent = '請先貼上職缺網址';
      status.classList.add('error');
      return;
    }
    status.classList.remove('error');
    status.textContent = '讀取中…';
    try {
      const found = await onboardingFetch('/api/job-link', { method: 'POST', body: { url: job.url } });
      q('.onboarding-company').value = found.company || '';
      q('.onboarding-position').value = found.position || '';
      q('.onboarding-jd').value = found.jd || '';
      fields.classList.remove('hidden');
      status.textContent = `✓ 讀到了：${found.company || '（公司未知）'} — ${found.position || '（職位未知）'}`;
    } catch (e) {
      fields.classList.remove('hidden');
      status.textContent = '這個網站不讓程式自動讀取（例如 104）。請打開職缺頁面，把公司、職位和職缺內容複製貼到下面。';
      status.classList.add('error');
    }
    sync();
  });

  next.textContent = '下一步';
  next.onclick = () => completeStep(3);
  sync();
}

function renderStepAnalyze(content, next) {
  const job = onboarding.job;
  content.innerHTML = `
    <p class="onboarding-hint">按下後會建立第一筆應徵並開始 AI 分析，大約需要 1 分鐘。</p>
    <p class="onboarding-hint">職缺：${escapeHtml(job.company || '（未填公司）')} — ${escapeHtml(job.position || '（未填職位）')}</p>`;
  next.textContent = '開始分析';
  next.disabled = !job.jd;
  next.onclick = async () => {
    closeOnboarding();
    await newApplication();
    document.getElementById('input-company').value = job.company || '新公司';
    document.getElementById('input-position').value = job.position || '新職位';
    document.getElementById('input-job-url').value = job.url;
    document.getElementById('input-jd').value = job.jd;
    await saveCurrentApp();
    runAnalysis();
  };
}

if (typeof module !== 'undefined') module.exports = { onboardingSteps, shouldOpenOnboarding };
