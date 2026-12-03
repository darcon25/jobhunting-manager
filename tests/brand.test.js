const request = require('supertest');
const path = require('path');

process.env.RESUME_PATH = path.join(__dirname, 'fixtures/mock-resume.md');

jest.mock('axios');
const axios = require('axios');

const app = require('../server');

// contrast against white helper (mirrors route logic) for assertions
function contrastWhite(hex) {
  const h = hex.replace('#', '');
  const toL = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const r = toL(parseInt(h.slice(0, 2), 16));
  const g = toL(parseInt(h.slice(2, 4), 16));
  const b = toL(parseInt(h.slice(4, 6), 16));
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (L + 0.05);
}

describe('POST /api/brand', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns 400 when url is missing', async () => {
    const res = await request(app).post('/api/brand').send({});
    expect(res.status).toBe(400);
  });

  it('extracts a brand color from a CSS variable and darkens it to be readable', async () => {
    axios.get.mockResolvedValue({
      data: '<html><style>:root{--color-primary:#E0FF4F}</style></html>'
    });
    const res = await request(app).post('/api/brand').send({ url: 'https://nebius.com' });
    expect(res.status).toBe(200);
    expect(res.body.source).toBe('#e0ff4f');
    // lime is unreadable on white; accent must be darkened
    expect(res.body.accent).not.toBe('#e0ff4f');
    expect(contrastWhite(res.body.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it('falls back to the default accent when fetching fails', async () => {
    axios.get.mockRejectedValue(new Error('network down'));
    const res = await request(app).post('/api/brand').send({ url: 'https://broken.example' });
    expect(res.status).toBe(200);
    expect(res.body.accent).toBe('#1e3a5f');
  });
});
