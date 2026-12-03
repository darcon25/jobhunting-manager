const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');

const mockComplete = jest.fn();
jest.mock('../lib/llm', () => {
  const actual = jest.requireActual('../lib/llm');
  return { ...actual, complete: (...args) => mockComplete(...args) };
});

let app;

function saved() {
  return JSON.parse(fs.readFileSync(process.env.CONFIG_PATH, 'utf-8'));
}

beforeEach(() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jm-settings-'));
  process.env.CONFIG_PATH = path.join(dir, 'config.json');
  delete process.env.ANTHROPIC_API_KEY;
  mockComplete.mockReset();
  jest.resetModules();
  app = require('../server');
});

describe('GET /api/settings', () => {
  test('不含完整 key，附三家服務商與模型清單', async () => {
    fs.writeFileSync(process.env.CONFIG_PATH, JSON.stringify({ provider: 'openai', apiKey: 'sk-very-secret-1234', model: 'gpt-5' }));
    const res = await request(app).get('/api/settings');
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('sk-very-secret-1234');
    expect(res.body.keyMasked).toBe('sk-...1234');
    expect(res.body.providers.map(p => p.id)).toEqual(['anthropic', 'openai', 'openrouter']);
    expect(res.body.providers[0].models).toContain('claude-sonnet-5-5');
    expect(res.body.providers[2].keyUrl).toBe('https://openrouter.ai/keys');
  });
});

describe('PUT /api/settings', () => {
  test('不支援的 provider → 400', async () => {
    const res = await request(app).put('/api/settings').send({ provider: 'gemini', apiKey: 'k', model: 'm' });
    expect(res.status).toBe(400);
  });

  test('model 空白 → 400', async () => {
    const res = await request(app).put('/api/settings').send({ provider: 'openai', apiKey: 'sk-123456789', model: ' ' });
    expect(res.status).toBe(400);
  });

  test('省略 apiKey → 保留舊 key、換掉 model', async () => {
    fs.writeFileSync(process.env.CONFIG_PATH, JSON.stringify({ provider: 'openai', apiKey: 'sk-keep-me-5678', model: 'gpt-5' }));
    const res = await request(app).put('/api/settings').send({ provider: 'openai', model: 'gpt-5-mini' });
    expect(res.status).toBe(200);
    expect(saved()).toMatchObject({ apiKey: 'sk-keep-me-5678', model: 'gpt-5-mini' });
    expect(res.body.keyMasked).toBe('sk-...5678');
  });

  test('onboarding 狀態可更新且不動到 key', async () => {
    fs.writeFileSync(process.env.CONFIG_PATH, JSON.stringify({ provider: 'openai', apiKey: 'sk-keep-me-5678', model: 'gpt-5' }));
    const res = await request(app).put('/api/settings/onboarding').send({ rulesSeen: true, tourDone: 'yes' });
    expect(res.body.onboarding).toEqual({ rulesSeen: true, tourDone: false });
    expect(saved().apiKey).toBe('sk-keep-me-5678');
  });
});

describe('POST /api/settings/test', () => {
  test('成功 → { ok: true } 且設定檔沒被改', async () => {
    mockComplete.mockResolvedValue('OK');
    const res = await request(app).post('/api/settings/test').send({ provider: 'openrouter', apiKey: 'sk-or-new', model: 'openai/gpt-5' });
    expect(res.body).toEqual({ ok: true });
    expect(mockComplete.mock.calls[0][0].override).toEqual({ provider: 'openrouter', apiKey: 'sk-or-new', model: 'openai/gpt-5' });
    expect(mockComplete.mock.calls[0][0].allowEmpty).toBe(true);
    expect(mockComplete.mock.calls[0][0].maxTokens).toBeGreaterThanOrEqual(256);
    expect(fs.existsSync(process.env.CONFIG_PATH)).toBe(false);
  });

  test('失敗 → { ok: false, error }', async () => {
    const { LlmError } = jest.requireActual('../lib/llm');
    mockComplete.mockRejectedValue(new LlmError('auth'));
    const res = await request(app).post('/api/settings/test').send({ provider: 'openai', apiKey: 'bad', model: 'gpt-5' });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(false);
    expect(res.body.error).toContain('OpenAI API Key 無效');
  });
});

describe('POST /api/settings/test 沒有 Key', () => {
  test('沒貼 Key 也沒存過 → 直接提示貼上 Key，不呼叫 AI', async () => {
    const res = await request(app).post('/api/settings/test').send({ provider: 'openai', model: 'gpt-5' });
    expect(res.body).toEqual({ ok: false, error: '請貼上 API Key' });
    expect(mockComplete).not.toHaveBeenCalled();
  });
});

describe('只允許本機存取', () => {
  test('不回傳 CORS 允許任意來源的標頭', async () => {
    const res = await request(app).get('/api/settings').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('server 只聽 127.0.0.1', () => {
    const src = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
    expect(src).toMatch(/app\.listen\(PORT, '127\.0\.0\.1'/);
    expect(src).not.toMatch(/require\('cors'\)/);
  });
});
