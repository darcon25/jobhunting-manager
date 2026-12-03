const request = require('supertest');

jest.mock('axios');
const axios = require('axios');
const app = require('../server');

const LINKEDIN_HTML = `
<h2 class="top-card-layout__title font-sans topcard__title">Senior Product Manager</h2>
<a class="topcard__org-name-link topcard__flavor--black-link" href="#">
  Globex
</a>
<span class="topcard__flavor topcard__flavor--bullet">
  Taipei, Taipei City, Taiwan
</span>
<div class="show-more-less-html__markup relative overflow-hidden">
  <strong>About The Role<br><br></strong>Lead product programs &amp; NPI.<br><br><strong>What You&#39;ll Do</strong><ul><li>Build plans</li><li>Drive suppliers</li></ul>
</div>`;

const post = (url) => request(app).post('/api/job-link').send({ url });

beforeEach(() => axios.get.mockReset());

describe('POST /api/job-link', () => {
  it('reads company, position and JD from a LinkedIn job URL through the guest page', async () => {
    axios.get.mockResolvedValue({ data: LINKEDIN_HTML });
    const res = await post('https://www.linkedin.com/jobs/view/1234567890/?trk=abc');
    expect(res.status).toBe(200);
    expect(axios.get.mock.calls[0][0]).toBe('https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/1234567890');
    expect(res.body.company).toBe('Globex');
    expect(res.body.position).toBe('Senior Product Manager');
    expect(res.body.jd).toContain('Lead product programs & NPI.');
    expect(res.body.jd).toContain("What You'll Do");
    expect(res.body.jd).toContain('- Build plans');
    expect(res.body.jd).not.toMatch(/<[a-z]/);
  });

  it('accepts LinkedIn search links that carry currentJobId', async () => {
    axios.get.mockResolvedValue({ data: LINKEDIN_HTML });
    await post('https://www.linkedin.com/jobs/search/?currentJobId=2345678901&keywords=pm');
    expect(axios.get.mock.calls[0][0]).toContain('/jobPosting/2345678901');
  });

  it('tells the user to paste manually for 104 links', async () => {
    const res = await post('https://www.104.com.tw/job/8abcd');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/104/);
    expect(axios.get).not.toHaveBeenCalled();
  });

  it('rejects other sites', async () => {
    const res = await post('https://careers.example.com/job/1');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/手動貼上/);
  });

  it('explains a closed or missing LinkedIn job', async () => {
    axios.get.mockRejectedValue({ response: { status: 404 } });
    const res = await post('https://www.linkedin.com/jobs/view/1/');
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/找不到/);
  });

  it('fails when the page has no JD', async () => {
    axios.get.mockResolvedValue({ data: '<html></html>' });
    const res = await post('https://www.linkedin.com/jobs/view/1/');
    expect(res.status).toBe(502);
  });
});
