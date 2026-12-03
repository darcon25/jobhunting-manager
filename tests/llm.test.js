const fs = require('fs');
const os = require('os');
const path = require('path');

const mockCreate = jest.fn();
jest.mock('@anthropic-ai/sdk', () => jest.fn().mockImplementation(() => ({ messages: { create: mockCreate } })));

let llm;

function setConfig(cfg) {
  fs.writeFileSync(process.env.CONFIG_PATH, JSON.stringify(cfg));
}

function fetchReply(status, body) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body), text: () => Promise.resolve(JSON.stringify(body)) });
}

beforeEach(() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jm-llm-'));
  process.env.CONFIG_PATH = path.join(dir, 'config.json');
  delete process.env.ANTHROPIC_API_KEY;
  mockCreate.mockReset();
  global.fetch = jest.fn();
  jest.resetModules();
  llm = require('../lib/llm');
});

describe('anthropic', () => {
  beforeEach(() => setConfig({ provider: 'anthropic', apiKey: 'sk-ant-key', model: 'claude-sonnet-5-5' }));

  test('帶 effort 時送 output_config，不帶時不送', async () => {
    mockCreate.mockResolvedValue({ content: [{ type: 'text', text: ' hi ' }] });
    expect(await llm.complete({ prompt: 'p', maxTokens: 10, effort: 'high' })).toBe('hi');
    expect(mockCreate.mock.calls[0][0].output_config).toEqual({ effort: 'high' });
    await llm.complete({ prompt: 'p', maxTokens: 10 });
    expect(mockCreate.mock.calls[1][0]).not.toHaveProperty('output_config');
    expect(mockCreate.mock.calls[1][0].model).toBe('claude-sonnet-5-5');
  });
});

describe('openai / openrouter', () => {
  test('openai：打官方網址、帶 Bearer、用 max_completion_tokens', async () => {
    setConfig({ provider: 'openai', apiKey: 'sk-openai', model: 'gpt-5' });
    global.fetch.mockReturnValue(fetchReply(200, { choices: [{ message: { content: 'ok' } }] }));
    expect(await llm.complete({ prompt: 'p', maxTokens: 50, effort: 'high' })).toBe('ok');
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer sk-openai');
    const body = JSON.parse(init.body);
    expect(body.max_completion_tokens).toBe(50);
    expect(body).not.toHaveProperty('max_tokens');
    expect(body).not.toHaveProperty('output_config');
    expect(body.messages).toEqual([{ role: 'user', content: 'p' }]);
  });

  test('openrouter：打 openrouter 網址、帶 X-Title', async () => {
    setConfig({ provider: 'openrouter', apiKey: 'sk-or', model: 'openai/gpt-5' });
    global.fetch.mockReturnValue(fetchReply(200, { choices: [{ message: { content: 'ok' } }] }));
    await llm.complete({ prompt: 'p', maxTokens: 50 });
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init.headers['X-Title']).toBe('Jobhunting Manager');
    expect(JSON.parse(init.body).max_tokens).toBe(50);
  });

  test('回 { choices: [] } → LlmError empty', async () => {
    setConfig({ provider: 'openai', apiKey: 'sk-openai', model: 'gpt-5' });
    global.fetch.mockReturnValue(fetchReply(200, { choices: [] }));
    await expect(llm.complete({ prompt: 'p', maxTokens: 5 })).rejects.toMatchObject({ code: 'empty' });
  });

  test.each([[401, 'auth'], [402, 'billing'], [429, 'rate'], [404, 'model'], [503, 'overloaded']])('HTTP %i → %s', async (status, code) => {
    setConfig({ provider: 'openai', apiKey: 'sk-openai', model: 'gpt-5' });
    global.fetch.mockReturnValue(fetchReply(status, { error: { message: 'nope' } }));
    await expect(llm.complete({ prompt: 'p', maxTokens: 5 })).rejects.toMatchObject({ code, status });
  });

  test('fetch throw → network', async () => {
    setConfig({ provider: 'openai', apiKey: 'sk-openai', model: 'gpt-5' });
    global.fetch.mockRejectedValue(new TypeError('fetch failed'));
    await expect(llm.complete({ prompt: 'p', maxTokens: 5 })).rejects.toMatchObject({ code: 'network' });
  });
});

describe('連線測試與額度', () => {
  test('OpenAI 429 insufficient_quota → billing（不是 rate）', async () => {
    setConfig({ provider: 'openai', apiKey: 'sk-openai', model: 'gpt-5' });
    global.fetch.mockReturnValue(fetchReply(429, { error: { message: 'You exceeded your current quota', code: 'insufficient_quota' } }));
    await expect(llm.complete({ prompt: 'p', maxTokens: 5 })).rejects.toMatchObject({ code: 'billing' });
  });

  test('allowEmpty：HTTP 200 但沒有文字（推理模型用完 token）也算成功', async () => {
    setConfig({ provider: 'openai', apiKey: 'sk-openai', model: 'gpt-5' });
    global.fetch.mockReturnValue(fetchReply(200, { choices: [{ message: { content: '' }, finish_reason: 'length' }] }));
    await expect(llm.complete({ prompt: 'p', maxTokens: 5, allowEmpty: true })).resolves.toBe('');
  });
});

describe('設定與錯誤訊息', () => {
  test('沒有 key → no_key，且不呼叫 fetch/SDK', async () => {
    await expect(llm.complete({ prompt: 'p', maxTokens: 5 })).rejects.toMatchObject({ code: 'no_key' });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  test('override 優先於已存設定', async () => {
    setConfig({ provider: 'anthropic', apiKey: 'sk-ant-key', model: 'claude-sonnet-5-5' });
    global.fetch.mockReturnValue(fetchReply(200, { choices: [{ message: { content: 'ok' } }] }));
    await llm.complete({ prompt: 'p', maxTokens: 5, override: { provider: 'openai', apiKey: 'sk-new', model: 'gpt-5' } });
    expect(global.fetch.mock.calls[0][0]).toBe('https://api.openai.com/v1/chat/completions');
    expect(mockCreate).not.toHaveBeenCalled();
  });

  test('anthropic SDK 的 400 credit balance → billing', async () => {
    setConfig({ provider: 'anthropic', apiKey: 'sk-ant-key', model: 'claude-sonnet-5-5' });
    mockCreate.mockRejectedValue(Object.assign(new Error('Your credit balance is too low'), { status: 400 }));
    await expect(llm.complete({ prompt: 'p', maxTokens: 5 })).rejects.toMatchObject({ code: 'billing' });
  });

  test('errorMessage 用目前服務商名稱', () => {
    setConfig({ provider: 'openrouter', apiKey: 'sk-or', model: 'x/y' });
    expect(llm.errorMessage(new llm.LlmError('auth'))).toContain('OpenRouter API Key 無效');
    expect(llm.errorMessage(new llm.LlmError('model'))).toContain('找不到模型「x/y」');
    expect(llm.errorMessage(new llm.LlmError('no_key'))).toContain('⚙ AI 設定');
  });
});
