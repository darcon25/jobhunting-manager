const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');

const EXAMPLE = path.join(__dirname, '../data/rules.example.md');
let dir;
let rules;
let app;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jm-rules-'));
  process.env.RULES_PATH = path.join(dir, 'rules.md');
  jest.resetModules();
  rules = require('../lib/rules');
  app = require('../server');
});

describe('parseRules', () => {
  test('只認得 ## 標題，大小寫不拘', () => {
    const parsed = rules.parseRules('# title\nignored\n## length\nL text\n## FACTS\nF text\n### Focus\nnot a section');
    expect(parsed.length).toBe('L text');
    expect(parsed.facts).toBe('F text\n### Focus\nnot a section');
    expect(parsed).not.toHaveProperty('focus');
  });

  test('空段落不放進結果', () => {
    expect(rules.parseRules('## Length\n\n## Facts\nF')).toEqual({ facts: 'F' });
  });
});

describe('loadRules', () => {
  test('example 有四段', () => {
    const example = rules.parseRules(fs.readFileSync(EXAMPLE, 'utf-8'));
    expect(Object.keys(example).sort()).toEqual(['facts', 'focus', 'length', 'screening']);
    expect(example.length).toMatch(/most recent role 4-5/);
  });

  test('Facts 段被刪光 → 用 example 的 Facts', () => {
    fs.writeFileSync(process.env.RULES_PATH, '## Length\nMY LENGTH\n## Facts\n\n');
    const loaded = rules.loadRules();
    const example = rules.parseRules(fs.readFileSync(EXAMPLE, 'utf-8'));
    expect(loaded.length).toBe('MY LENGTH');
    expect(loaded.facts).toBe(example.facts);
    expect(loaded.screening).toBe(example.screening);
  });
});

describe('/api/rules', () => {
  test('rules.md 不存在 → GET 從 example 建立並回傳 4 段說明', async () => {
    const res = await request(app).get('/api/rules');
    expect(res.status).toBe(200);
    expect(res.body.content).toBe(fs.readFileSync(EXAMPLE, 'utf-8'));
    expect(fs.existsSync(process.env.RULES_PATH)).toBe(true);
    expect(res.body.sections.map(s => s.key)).toEqual(['length', 'facts', 'focus', 'screening']);
  });

  test('PUT 先備份再寫入', async () => {
    fs.writeFileSync(process.env.RULES_PATH, '## Length\nOLD');
    const res = await request(app).put('/api/rules').send({ content: '## Length\nNEW' });
    expect(res.status).toBe(200);
    expect(fs.readFileSync(process.env.RULES_PATH, 'utf-8')).toBe('## Length\nNEW');
    const backups = fs.readdirSync(path.join(dir, 'rules-backups'));
    expect(backups).toHaveLength(1);
    expect(fs.readFileSync(path.join(dir, 'rules-backups', backups[0]), 'utf-8')).toBe('## Length\nOLD');
    expect(res.body.backup).toBe(backups[0]);
  });

  test('PUT 空字串 → 400', async () => {
    const res = await request(app).put('/api/rules').send({ content: '   ' });
    expect(res.status).toBe(400);
  });

  test('POST /reset 後內容等於 example', async () => {
    fs.writeFileSync(process.env.RULES_PATH, '## Length\nMINE');
    const res = await request(app).post('/api/rules/reset');
    expect(res.status).toBe(200);
    expect(res.body.content).toBe(fs.readFileSync(EXAMPLE, 'utf-8'));
    expect(fs.readFileSync(process.env.RULES_PATH, 'utf-8')).toBe(res.body.content);
    expect(fs.readdirSync(path.join(dir, 'rules-backups'))).toHaveLength(1);
  });
});
