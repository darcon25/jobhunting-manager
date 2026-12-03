const request = require('supertest');
const path = require('path');

process.env.RESUME_PATH = path.join(__dirname, 'fixtures/mock-resume.md');

const app = require('../server');

describe('POST /api/docx', () => {
  it('returns a .docx file for given markdown', async () => {
    const res = await request(app)
      .post('/api/docx')
      .send({
        markdown: '# Jane Chen\n\n## Experience\n- Led ODM programs **well**\n\n---\n\nSummary line.',
        filename: 'Nebius_TPM_Resume',
        accent: '#1e3a5f'
      })
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', c => chunks.push(Buffer.from(c)));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('wordprocessingml.document');
    expect(res.headers['content-disposition']).toContain('.docx');
    // .docx is a ZIP archive — must start with the PK magic bytes
    expect(res.body.slice(0, 2).toString('latin1')).toBe('PK');
    expect(res.body.length).toBeGreaterThan(500);
  });

  it('returns 400 when markdown is missing', async () => {
    const res = await request(app).post('/api/docx').send({ filename: 'x' });
    expect(res.status).toBe(400);
  });
});
