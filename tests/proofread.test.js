const request = require('supertest');

process.env.ANTHROPIC_API_KEY = 'test-key';

const mockResponses = [];
const mockParams = [];

jest.mock('@anthropic-ai/sdk', () => jest.fn().mockImplementation(() => ({
  messages: {
    create: jest.fn((params) => {
      mockParams.push(params);
      const next = mockResponses.shift();
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    })
  }
})));

const aiText = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj) }] });
const app = require('../server');

beforeEach(() => { mockResponses.length = 0; mockParams.length = 0; });

const RESUME = '- Create & review global offfering matrix\n- Automation and LLM tool utliziation';
const COVER = 'Dear team,\n\nI am exited to apply.';

describe('POST /api/proofread', () => {
  it('returns issues whose original text really appears in the document', async () => {
    mockResponses.push(aiText({ issues: [
      { doc: 'resume', original: 'offfering', suggestion: 'offering', type: 'spelling', reason: 'typo' },
      { doc: 'cover_letter', original: 'I am exited', suggestion: 'I am excited', type: 'spelling', reason: 'wrong word' },
      { doc: 'resume', original: 'not in the text', suggestion: 'x', type: 'grammar', reason: 'hallucinated' },
      { doc: 'resume', original: 'utliziation', suggestion: 'utliziation', type: 'spelling', reason: 'no-op' }
    ] }));
    const res = await request(app).post('/api/proofread').send({ resume: RESUME, cover_letter: COVER });
    expect(res.status).toBe(200);
    expect(res.body.issues).toEqual([
      { doc: 'resume', original: 'offfering', suggestion: 'offering', type: 'spelling', reason: 'typo' },
      { doc: 'cover_letter', original: 'I am exited', suggestion: 'I am excited', type: 'spelling', reason: 'wrong word' }
    ]);
  });

  it('only asks for spelling and grammar, never rewriting, and protects proper nouns', async () => {
    mockResponses.push(aiText({ issues: [] }));
    await request(app).post('/api/proofread').send({ resume: RESUME, cover_letter: COVER });
    const prompt = mockParams[0].messages[0].content;
    expect(prompt).toMatch(/spelling/i);
    expect(prompt).toMatch(/grammar/i);
    expect(prompt).toMatch(/do not rewrite/i);
    expect(prompt).toMatch(/proper nouns/i);
    expect(prompt).toContain(RESUME);
    expect(prompt).toContain(COVER);
  });

  it('works with only a resume', async () => {
    mockResponses.push(aiText({ issues: [] }));
    const res = await request(app).post('/api/proofread').send({ resume: RESUME });
    expect(res.status).toBe(200);
    expect(res.body.issues).toEqual([]);
  });

  it('returns 400 without any text', async () => {
    const res = await request(app).post('/api/proofread').send({});
    expect(res.status).toBe(400);
  });

  it('returns 500 with a readable message when the AI reply is not JSON', async () => {
    mockResponses.push({ content: [{ type: 'text', text: 'sorry' }] });
    const res = await request(app).post('/api/proofread').send({ resume: RESUME });
    expect(res.status).toBe(500);
    expect(res.body.error).toBeTruthy();
  });
});
