const request = require('supertest');
const path = require('path');

process.env.RESUME_PATH = path.join(__dirname, 'fixtures/mock-resume.md');
process.env.TAVILY_API_KEY = 'test-key';

jest.mock('axios');
const axios = require('axios');

const app = require('../server');

describe('POST /api/company-research', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    axios.post.mockResolvedValue({
      data: {
        answer: 'Test company information about the query topic.',
        results: []
      }
    });
  });

  it('returns culture, vision, news for a company', async () => {
    const res = await request(app)
      .post('/api/company-research')
      .send({ company: 'Google' });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('culture');
    expect(res.body).toHaveProperty('vision');
    expect(res.body).toHaveProperty('news');
    expect(typeof res.body.culture).toBe('string');
  });

  it('calls Tavily API 3 times (one per topic)', async () => {
    await request(app)
      .post('/api/company-research')
      .send({ company: 'Apple' });
    expect(axios.post).toHaveBeenCalledTimes(3);
  });

  it('returns 400 when company is missing', async () => {
    const res = await request(app)
      .post('/api/company-research')
      .send({});
    expect(res.status).toBe(400);
  });
});
