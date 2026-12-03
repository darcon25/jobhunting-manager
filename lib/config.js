const fs = require('fs');
const path = require('path');

const PROVIDERS = {
  anthropic: { label: 'Claude', keyUrl: 'https://console.anthropic.com/settings/keys' },
  openai: { label: 'OpenAI', keyUrl: 'https://platform.openai.com/api-keys', baseUrl: 'https://api.openai.com/v1' },
  openrouter: { label: 'OpenRouter', keyUrl: 'https://openrouter.ai/keys', baseUrl: 'https://openrouter.ai/api/v1' }
};

const ENV_FALLBACK_MODEL = 'claude-sonnet-5-5';

function configPath() {
  return process.env.CONFIG_PATH || path.join(__dirname, '../data/config.json');
}

function readFile() {
  try {
    const data = JSON.parse(fs.readFileSync(configPath(), 'utf-8'));
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function withDefaults(data) {
  return {
    provider: data.provider || null,
    apiKey: data.apiKey || '',
    model: data.model || '',
    onboarding: {
      rulesSeen: Boolean(data.onboarding?.rulesSeen),
      tourDone: Boolean(data.onboarding?.tourDone)
    }
  };
}

function readConfig() {
  const file = readFile();
  if (file?.provider) return withDefaults(file);
  // 舊版只用 .env 設 Claude Key：沒有設定檔時沿用，維持相容
  const envKey = process.env.ANTHROPIC_API_KEY;
  if (envKey) return withDefaults({ ...file, provider: 'anthropic', apiKey: envKey, model: ENV_FALLBACK_MODEL });
  return withDefaults(file || {});
}

function writeConfig(patch) {
  const current = readFile() || {};
  const merged = {
    ...current,
    ...patch,
    onboarding: { ...current.onboarding, ...patch.onboarding }
  };
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(merged, null, 2), 'utf-8');
  return readConfig();
}

function maskKey(key) {
  if (!key) return '';
  if (key.length <= 8) return '****';
  return `${key.slice(0, 3)}...${key.slice(-4)}`;
}

function publicConfig() {
  const cfg = readConfig();
  return {
    provider: cfg.provider,
    model: cfg.model,
    keyMasked: maskKey(cfg.apiKey),
    hasKey: Boolean(cfg.apiKey),
    onboarding: cfg.onboarding
  };
}

module.exports = { PROVIDERS, configPath, readConfig, writeConfig, maskKey, publicConfig };
