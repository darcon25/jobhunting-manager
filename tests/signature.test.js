const request = require('supertest');
const path = require('path');
const fs = require('fs');

const tmpDir = path.join(__dirname, 'fixtures/tmp-signature');
const tmpSignature = path.join(tmpDir, 'signature.md');

process.env.SIGNATURE_PATH = tmpSignature;

const app = require('../server');

beforeEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });
  process.env.SIGNATURE_PATH = tmpSignature;
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('GET /api/signature', () => {
  it('returns the signature content', async () => {
    fs.writeFileSync(tmpSignature, '您好：\n\n· LinkedIn：https://example.com\n', 'utf-8');

    const res = await request(app).get('/api/signature');

    expect(res.status).toBe(200);
    expect(res.body.content).toContain('LinkedIn');
  });

  it('returns the example signature when the file does not exist yet', async () => {
    const res = await request(app).get('/api/signature');
    expect(res.status).toBe(200);
    const example = fs.readFileSync(path.join(__dirname, '../data/signature.example.md'), 'utf-8');
    expect(res.body.content).toBe(example);
    expect(res.body.content).toContain('Jane Chen');
  });
});

describe('PUT /api/signature', () => {
  it('writes new content to the signature file', async () => {
    const res = await request(app)
      .put('/api/signature')
      .send({ content: '您好：\n\n· 個人網站：https://example.com/jane\n' });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(fs.readFileSync(tmpSignature, 'utf-8')).toContain('example.com/jane');
  });

  it('creates the file on first save when it does not exist yet', async () => {
    expect(fs.existsSync(tmpSignature)).toBe(false);

    await request(app).put('/api/signature').send({ content: '第一次儲存\n' });

    expect(fs.readFileSync(tmpSignature, 'utf-8')).toBe('第一次儲存\n');
  });

  it('rejects empty content without touching the file', async () => {
    fs.writeFileSync(tmpSignature, '原本的簽名檔\n', 'utf-8');

    const res = await request(app).put('/api/signature').send({ content: '   ' });

    expect(res.status).toBe(400);
    expect(fs.readFileSync(tmpSignature, 'utf-8')).toBe('原本的簽名檔\n');
  });

  it('rejects a missing content field', async () => {
    fs.writeFileSync(tmpSignature, '原本的簽名檔\n', 'utf-8');

    const res = await request(app).put('/api/signature').send({});

    expect(res.status).toBe(400);
    expect(fs.readFileSync(tmpSignature, 'utf-8')).toBe('原本的簽名檔\n');
  });
});
