const request = require('supertest');
const path = require('path');

process.env.RESUME_PATH = path.join(__dirname, 'fixtures/mock-resume.md');
process.env.ANTHROPIC_API_KEY = 'test-key';

const mockZh = {
  tailored_resume: '# 陳小珍 (Jane)\n\n## 工作經歷\n...',
  cover_letter: '敬啟者：\n\n第一段...\n\n第二段...\n\n第三段...\n\n此致\nMax'
};
const mockEn = {
  tailored_resume: '# Jane Chen\n\n## Experience\n...',
  cover_letter: 'Dear Hiring Manager,\n\nParagraph 1...\n\nSincerely,\nMax'
};
// Every prompt sent to the model, so tests can assert which direction was requested.
const mockPrompts = [];
const mockResponses = [];

jest.mock('@anthropic-ai/sdk', () => {
  return jest.fn().mockImplementation(() => ({
    messages: {
      create: jest.fn((params) => {
        mockPrompts.push(params.messages[0].content);
        return Promise.resolve(
          mockResponses.length
            ? mockResponses.shift()
            : { content: [{ text: JSON.stringify(mockZh) }] }
        );
      })
    }
  }));
});

const app = require('../server');

beforeEach(() => { mockPrompts.length = 0; mockResponses.length = 0; });

describe('POST /api/localize', () => {
  it('returns localized Traditional Chinese resume and cover letter', async () => {
    const res = await request(app)
      .post('/api/localize')
      .send({
        resume: '# Resume\n\n## Experience\n- Led ODM projects',
        cover_letter: 'Dear Hiring Manager,\n\nI am excited...'
      });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('tailored_resume');
    expect(res.body).toHaveProperty('cover_letter');
    expect(res.body.tailored_resume).toContain('工作經歷');
  });

  it('defaults to Traditional Chinese when target is omitted', async () => {
    await request(app)
      .post('/api/localize')
      .send({ resume: '# Resume', cover_letter: 'Dear Hiring Manager,' });
    expect(mockPrompts[0]).toContain('into fluent, natural Traditional Chinese');
  });

  it('rewrites into English when target is "en"', async () => {
    mockResponses.push({ content: [{ text: JSON.stringify(mockEn) }] });
    const res = await request(app)
      .post('/api/localize')
      .send({
        resume: '# 陳小珍\n\n## 工作經歷\n- 主導 ODM 專案',
        cover_letter: '敬啟者：\n\n第一段...',
        target: 'en'
      });
    expect(res.status).toBe(200);
    expect(mockPrompts[0]).toContain('into fluent, natural professional English');
    expect(res.body.tailored_resume).toContain('Experience');
  });

  it('returns 400 for an unsupported target', async () => {
    const res = await request(app)
      .post('/api/localize')
      .send({ resume: '# Resume', cover_letter: 'Dear...', target: 'jp' });
    expect(res.status).toBe(400);
  });

  it('returns 400 when resume or cover_letter is missing', async () => {
    const res = await request(app)
      .post('/api/localize')
      .send({ resume: 'only resume' });
    expect(res.status).toBe(400);
  });
});
