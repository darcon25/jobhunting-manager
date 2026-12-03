const PROVIDER_NOTES = {
  anthropic: 'Anthropic 公司的 Claude，寫作品質穩定。到 Anthropic Console 申請 Key，需要先儲值。',
  openai: 'OpenAI 的 GPT 系列（ChatGPT 背後的模型）。注意：ChatGPT Plus 訂閱不能用，要另外到 OpenAI Platform 申請 API Key 並儲值。',
  openrouter: '一個 Key 就能用很多家模型（Claude、GPT、Gemini…），適合想比較不同模型的人。'
};

const CUSTOM_MODEL = '__custom__';

function aiEscape(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function aiFetch(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '請求失敗');
  return data;
}

async function renderAiSettingsForm(container, { onSaved } = {}) {
  const settings = await aiFetch('/api/settings');
  let provider = settings.provider || 'anthropic';

  function modelOptions(p) {
    const info = settings.providers.find(x => x.id === p);
    const current = p === settings.provider ? settings.model : '';
    const known = info.models.includes(current) || !current;
    const opts = info.models.map(m => `<option value="${aiEscape(m)}" ${m === current ? 'selected' : ''}>${aiEscape(m)}</option>`);
    opts.push(`<option value="${CUSTOM_MODEL}" ${known ? '' : 'selected'}>自行輸入模型名稱…</option>`);
    return { html: opts.join(''), custom: known ? '' : current };
  }

  function draw() {
    const info = settings.providers.find(x => x.id === provider);
    const models = modelOptions(provider);
    const keyHint = provider === settings.provider && settings.hasKey
      ? `已設定 ${aiEscape(settings.keyMasked)}，留空表示沿用`
      : '貼上 API Key';
    container.innerHTML = `
      <p class="ai-explain">API Key 就像一把鑰匙，讓這個工具用你的帳號呼叫 AI。費用由服務商依用量向你收取，Key 只存在你自己電腦的 data/config.json。</p>
      <div class="ai-providers">
        ${settings.providers.map(p => `
          <label class="ai-provider ${p.id === provider ? 'active' : ''}">
            <input type="radio" name="ai-provider" value="${p.id}" ${p.id === provider ? 'checked' : ''}> ${aiEscape(p.label)}
          </label>`).join('')}
      </div>
      <p class="ai-note">${aiEscape(PROVIDER_NOTES[provider])}
        <a href="${aiEscape(info.keyUrl)}" target="_blank" rel="noopener">申請 ${aiEscape(info.label)} API Key ↗</a></p>
      <label class="ai-label">API Key</label>
      <input type="password" class="ai-key" placeholder="${keyHint}" autocomplete="off">
      <label class="ai-label">模型（各模型差異請看 README）</label>
      <select class="ai-model input-select">${models.html}</select>
      <input type="text" class="ai-model-custom ${models.custom ? '' : 'hidden'}" placeholder="例如 claude-sonnet-5-5" value="${aiEscape(models.custom)}">
      <div class="ai-actions">
        <button type="button" class="btn-primary ai-save">測試連線並儲存</button>
        <span class="ai-status status-text"></span>
      </div>`;

    container.querySelectorAll('input[name="ai-provider"]').forEach(r => r.addEventListener('change', () => {
      provider = r.value;
      draw();
    }));
    const select = container.querySelector('.ai-model');
    const custom = container.querySelector('.ai-model-custom');
    select.addEventListener('change', () => custom.classList.toggle('hidden', select.value !== CUSTOM_MODEL));
    container.querySelector('.ai-save').addEventListener('click', save);
  }

  async function save() {
    const btn = container.querySelector('.ai-save');
    const status = container.querySelector('.ai-status');
    const select = container.querySelector('.ai-model');
    const model = select.value === CUSTOM_MODEL ? container.querySelector('.ai-model-custom').value.trim() : select.value;
    const apiKey = container.querySelector('.ai-key').value.trim();
    status.classList.remove('error');
    if (!model) {
      status.textContent = '請輸入模型名稱';
      status.classList.add('error');
      return;
    }
    btn.disabled = true;
    status.textContent = '測試連線中…';
    try {
      const result = await aiFetch('/api/settings/test', { method: 'POST', body: { provider, apiKey, model } });
      if (!result.ok) {
        status.textContent = `⚠ ${result.error}`;
        status.classList.add('error');
        return;
      }
      const saved = await aiFetch('/api/settings', { method: 'PUT', body: { provider, apiKey, model } });
      Object.assign(settings, saved);
      status.textContent = '✓ 連線成功，已儲存';
      if (onSaved) onSaved(saved);
    } catch (e) {
      status.textContent = `⚠ ${e.message}`;
      status.classList.add('error');
    } finally {
      btn.disabled = false;
    }
  }

  draw();
}
