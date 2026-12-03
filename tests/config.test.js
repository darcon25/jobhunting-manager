const fs = require('fs');
const os = require('os');
const path = require('path');

let dir;
let config;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jm-config-'));
  process.env.CONFIG_PATH = path.join(dir, 'config.json');
  delete process.env.ANTHROPIC_API_KEY;
  jest.resetModules();
  config = require('../lib/config');
});

describe('readConfig', () => {
  test('沒有檔案也沒有 env → provider null、hasKey false', () => {
    expect(config.readConfig().provider).toBeNull();
    expect(config.publicConfig().hasKey).toBe(false);
  });

  test('只有 ANTHROPIC_API_KEY env → provider anthropic、預設模型、hasKey true', () => {
    process.env.ANTHROPIC_API_KEY = 'sk-ant-envkey123456';
    const cfg = config.readConfig();
    expect(cfg.provider).toBe('anthropic');
    expect(cfg.model).toBe('claude-sonnet-5-5');
    expect(cfg.apiKey).toBe('sk-ant-envkey123456');
    expect(config.publicConfig().hasKey).toBe(true);
  });

  test('config.json 優先於 env', () => {
    process.env.ANTHROPIC_API_KEY = 'sk-ant-envkey123456';
    fs.writeFileSync(process.env.CONFIG_PATH, JSON.stringify({ provider: 'openai', apiKey: 'sk-file-999999', model: 'gpt-5' }));
    const cfg = config.readConfig();
    expect(cfg.provider).toBe('openai');
    expect(cfg.apiKey).toBe('sk-file-999999');
  });

  test('config.json 不是合法 JSON → 視同沒有檔案，不丟錯', () => {
    fs.writeFileSync(process.env.CONFIG_PATH, '{not json');
    expect(() => config.readConfig()).not.toThrow();
    expect(config.readConfig().provider).toBeNull();
  });
});

describe('writeConfig', () => {
  test('合併 onboarding 時不會清掉既有 apiKey 與 tourDone', () => {
    config.writeConfig({ provider: 'openrouter', apiKey: 'sk-or-abcdefgh1234', model: 'x/y', onboarding: { tourDone: true } });
    config.writeConfig({ onboarding: { rulesSeen: true } });
    const cfg = config.readConfig();
    expect(cfg.apiKey).toBe('sk-or-abcdefgh1234');
    expect(cfg.onboarding).toEqual({ rulesSeen: true, tourDone: true });
  });
});

describe('maskKey / publicConfig', () => {
  test('遮罩格式', () => {
    expect(config.maskKey('sk-ant-abcdef123456')).toBe('sk-...3456');
    expect(config.maskKey('short')).toBe('****');
    expect(config.maskKey('')).toBe('');
  });

  test('publicConfig 不含完整 apiKey', () => {
    config.writeConfig({ provider: 'openai', apiKey: 'sk-secret-key-abcdef', model: 'gpt-5' });
    const out = JSON.stringify(config.publicConfig());
    expect(out).not.toContain('sk-secret-key-abcdef');
    expect(config.publicConfig().keyMasked).toBe('sk-...cdef');
  });
});
