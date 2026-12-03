const Anthropic = require('@anthropic-ai/sdk');
const { PROVIDERS, readConfig } = require('./config');

class LlmError extends Error {
  constructor(code, { status, message, model, provider } = {}) {
    super(message || code);
    this.code = code;
    this.status = status;
    this.model = model;
    this.provider = provider;
  }
}

function classify(status, message = '') {
  const msg = message.toLowerCase();
  if (status === 401 || status === 403) return 'auth';
  if (status === 402 || (status === 400 && /credit|billing/.test(msg))) return 'billing';
  if (status === 429) return /quota|insufficient/.test(msg) ? 'billing' : 'rate';
  if (status === 529 || status === 503 || msg.includes('overloaded')) return 'overloaded';
  if (status === 404 || (status === 400 && msg.includes('model'))) return 'model';
  return 'unknown';
}

function resolve(override = {}) {
  const saved = readConfig();
  const provider = override.provider || saved.provider;
  const sameProvider = provider === saved.provider;
  return {
    provider,
    apiKey: override.apiKey || (sameProvider ? saved.apiKey : ''),
    model: override.model || saved.model
  };
}

async function callAnthropic({ apiKey, model }, prompt, maxTokens, effort) {
  const client = new Anthropic({ apiKey });
  const params = { model, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] };
  if (effort) params.output_config = { effort };
  let msg;
  try {
    msg = await client.messages.create(params);
  } catch (err) {
    if (err.status) throw new LlmError(classify(err.status, err.message), { status: err.status, message: err.message, model });
    throw new LlmError('network', { message: err.message, model });
  }
  return (msg.content || []).filter(b => typeof b.text === 'string').map(b => b.text).join('');
}

async function callOpenAiCompatible({ provider, apiKey, model }, prompt, maxTokens) {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
  const body = { model, messages: [{ role: 'user', content: prompt }] };
  if (provider === 'openai') {
    body.max_completion_tokens = maxTokens;
  } else {
    body.max_tokens = maxTokens;
    headers['HTTP-Referer'] = 'http://localhost:3000';
    headers['X-Title'] = 'Jobhunting Manager';
  }
  let res;
  try {
    res = await fetch(`${PROVIDERS[provider].baseUrl}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch (err) {
    throw new LlmError('network', { message: err.message, model });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data?.error?.message || `HTTP ${res.status}`;
    throw new LlmError(classify(res.status, message), { status: res.status, message, model });
  }
  return data?.choices?.[0]?.message?.content || '';
}

async function complete({ prompt, maxTokens, effort, override, allowEmpty = false }) {
  const cfg = resolve(override);
  if (!cfg.provider || !PROVIDERS[cfg.provider] || !cfg.apiKey) throw new LlmError('no_key', { provider: cfg.provider });
  let text;
  try {
    text = cfg.provider === 'anthropic'
      ? await callAnthropic(cfg, prompt, maxTokens, effort)
      : await callOpenAiCompatible(cfg, prompt, maxTokens);
  } catch (err) {
    if (err instanceof LlmError) err.provider = cfg.provider;
    throw err;
  }
  const trimmed = String(text || '').trim();
  if (!trimmed && !allowEmpty) throw new LlmError('empty', { model: cfg.model, provider: cfg.provider });
  return trimmed;
}

function errorMessage(err) {
  const cfg = readConfig();
  const label = PROVIDERS[err?.provider || cfg.provider]?.label || 'AI 服務';
  const model = err?.model || cfg.model;
  switch (err?.code) {
    case 'no_key': return '尚未設定 AI 服務，請到左側欄「⚙ AI 設定」填入 API Key';
    case 'auth': return `${label} API Key 無效，請到「⚙ AI 設定」重新貼上`;
    case 'billing': return `${label} 帳戶餘額不足或尚未開通付費`;
    case 'rate': return `${label} 請求太頻繁，請稍後再試`;
    case 'overloaded': return `${label} 目前忙碌中，請稍後再試`;
    case 'model': return `找不到模型「${model}」，請到「⚙ AI 設定」確認模型名稱`;
    case 'empty': return 'AI 沒有回應內容，請再試一次';
    case 'network': return `連不上 ${label}，請檢查網路`;
    default: return `${label} 呼叫失敗：${err?.message || err}`;
  }
}

module.exports = { LlmError, complete, errorMessage };
