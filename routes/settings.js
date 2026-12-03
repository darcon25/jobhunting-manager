const express = require('express');
const router = express.Router();
const { PROVIDERS, readConfig, writeConfig, publicConfig } = require('../lib/config');
const { complete, errorMessage } = require('../lib/llm');

const MODELS = {
  anthropic: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'],
  openai: ['gpt-5', 'gpt-5-mini'],
  openrouter: ['anthropic/claude-sonnet-5.5', 'anthropic/claude-opus-5.5', 'openai/gpt-5']
};

function providerList() {
  return Object.entries(PROVIDERS).map(([id, p]) => ({ id, label: p.label, keyUrl: p.keyUrl, models: MODELS[id] }));
}

function validate({ provider, model }) {
  if (!PROVIDERS[provider]) return '不支援的 AI 服務商';
  if (typeof model !== 'string' || !model.trim()) return '請選擇或輸入模型名稱';
  return null;
}

router.get('/', (req, res) => {
  res.json({ ...publicConfig(), providers: providerList() });
});

router.put('/', (req, res) => {
  const { provider, apiKey, model } = req.body || {};
  const invalid = validate({ provider, model });
  if (invalid) return res.status(400).json({ error: invalid });
  const keepKey = readConfig().provider === provider ? readConfig().apiKey : '';
  const key = typeof apiKey === 'string' && apiKey.trim() ? apiKey.trim() : keepKey;
  if (!key) return res.status(400).json({ error: '請貼上 API Key' });
  writeConfig({ provider, apiKey: key, model: model.trim() });
  res.json(publicConfig());
});

router.put('/onboarding', (req, res) => {
  const patch = {};
  for (const k of ['rulesSeen', 'tourDone']) {
    if (k in (req.body || {})) patch[k] = req.body[k] === true;
  }
  writeConfig({ onboarding: patch });
  res.json(publicConfig());
});

router.post('/test', async (req, res) => {
  const { provider, apiKey, model } = req.body || {};
  const invalid = validate({ provider, model });
  if (invalid) return res.json({ ok: false, error: invalid });
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  const saved = readConfig();
  if (!key && !(saved.provider === provider && saved.apiKey)) return res.json({ ok: false, error: '請貼上 API Key' });
  try {
    await complete({
      prompt: 'Reply with OK.',
      // 推理型模型會先用 token 思考；只要服務商回 200 就代表 Key、模型都能用
      maxTokens: 512,
      allowEmpty: true,
      override: { provider, apiKey: key, model: model.trim() }
    });
    res.json({ ok: true });
  } catch (err) {
    if (err && !err.provider) err.provider = provider;
    res.json({ ok: false, error: errorMessage(err) });
  }
});

module.exports = router;
