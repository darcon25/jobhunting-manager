const request = require('supertest');
const path = require('path');
const fs = require('fs');
const os = require('os');

const TEST_DATA_DIR = path.join(os.tmpdir(), `maxjob-test-${Date.now()}`);
process.env.APPLICATIONS_DIR = TEST_DATA_DIR;
process.env.RESUME_PATH = path.join(__dirname, 'fixtures/mock-resume.md');

const app = require('../server');

afterAll(() => {
  if (fs.existsSync(TEST_DATA_DIR)) {
    fs.rmSync(TEST_DATA_DIR, { recursive: true });
  }
});

describe('Applications CRUD', () => {
  let createdId;

  it('POST /api/applications creates a new application', async () => {
    const res = await request(app)
      .post('/api/applications')
      .send({ company: 'Google', position: 'Product Manager' });
    expect(res.status).toBe(201);
    expect(res.body.company).toBe('Google');
    expect(res.body.position).toBe('Product Manager');
    expect(res.body.id).toMatch(/google-product-manager/);
    createdId = res.body.id;
  });

  it('creates application with company_website field', async () => {
    const res = await request(app)
      .post('/api/applications')
      .send({ company: 'Nebius', position: 'PM' });
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('company_website', '');
  });

  it('GET /api/applications lists all applications', async () => {
    const res = await request(app).get('/api/applications');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body[0]).toHaveProperty('company');
  });

  it('GET /api/applications/:id returns a single application', async () => {
    const res = await request(app).get(`/api/applications/${createdId}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(createdId);
    expect(res.body).toHaveProperty('company_research');
    expect(res.body).toHaveProperty('analysis');
  });

  it('PUT /api/applications/:id updates the application', async () => {
    const res = await request(app)
      .put(`/api/applications/${createdId}`)
      .send({ jd: 'We are looking for a PM...' });
    expect(res.status).toBe(200);
    expect(res.body.jd).toBe('We are looking for a PM...');
    expect(res.body.id).toBe(createdId);
  });

  it('DELETE /api/applications/:id deletes the application', async () => {
    const res = await request(app).delete(`/api/applications/${createdId}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const checkRes = await request(app).get(`/api/applications/${createdId}`);
    expect(checkRes.status).toBe(404);
  });

  it('GET /api/applications/:id returns 404 for missing id', async () => {
    const res = await request(app).get('/api/applications/nonexistent-id');
    expect(res.status).toBe(404);
  });
});

describe('Application status and dates', () => {
  let id;

  beforeEach(async () => {
    const res = await request(app)
      .post('/api/applications')
      .send({ company: 'Statuscorp', position: 'PM' });
    id = res.body.id;
  });

  afterEach(async () => {
    await request(app).delete(`/api/applications/${id}`);
  });

  it('starts a new application in the todo column with blank dates', async () => {
    const res = await request(app).get(`/api/applications/${id}`);

    expect(res.body.status).toBe('todo');
    expect(res.body.applied_at).toBe('');
    expect(res.body.replied_at).toBe('');
  });

  it('includes status and both dates in the list response', async () => {
    const applied = new Date().toLocaleDateString('sv-SE');
    await request(app)
      .put(`/api/applications/${id}`)
      .send({ status: 'active', applied_at: applied });

    const res = await request(app).get('/api/applications');
    const row = res.body.find(a => a.id === id);

    expect(row.status).toBe('active');
    expect(row.applied_at).toBe(applied);
    expect(row).toHaveProperty('replied_at', '');
  });

  it('treats a legacy record with no status as todo', async () => {
    const legacyId = 'legacy-no-status';
    fs.writeFileSync(
      path.join(TEST_DATA_DIR, `${legacyId}.json`),
      JSON.stringify({ id: legacyId, company: 'Old Co', position: 'PM', updated_at: '2026-08-01T00:00:00.000Z' }),
      'utf-8'
    );

    const res = await request(app).get('/api/applications');
    const row = res.body.find(a => a.id === legacyId);

    expect(row.status).toBe('todo');
    expect(row.applied_at).toBe('');

    fs.unlinkSync(path.join(TEST_DATA_DIR, `${legacyId}.json`));
  });

  it('moves an application to another column', async () => {
    const res = await request(app)
      .put(`/api/applications/${id}`)
      .send({ status: 'rejected', replied_at: '2026-08-25' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('rejected');
    expect(res.body.replied_at).toBe('2026-08-25');
  });

  it('accepts the offer column', async () => {
    const res = await request(app)
      .put(`/api/applications/${id}`)
      .send({ status: 'offer', replied_at: '2026-09-01' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('offer');

    const row = (await request(app).get('/api/applications')).body.find(a => a.id === id);
    expect(row.status).toBe('offer');
  });

  it('rejects an unknown status without changing the record', async () => {
    await request(app).put(`/api/applications/${id}`).send({ status: 'active' });

    const res = await request(app).put(`/api/applications/${id}`).send({ status: 'interviewing' });

    expect(res.status).toBe(400);
    const after = await request(app).get(`/api/applications/${id}`);
    expect(after.body.status).toBe('active');
  });
});

describe('列表回傳 has_jd，供健檢挑選比對對象', () => {
  it('GET /api/applications 每筆都帶 has_jd', async () => {
    const created = await request(app)
      .post('/api/applications')
      .send({ company: 'HasJD', position: 'Engineer' });
    await request(app)
      .put(`/api/applications/${created.body.id}`)
      .send({ jd: 'We are looking for an engineer.' });

    const res = await request(app).get('/api/applications');
    expect(res.status).toBe(200);
    const withJd = res.body.find(a => a.id === created.body.id);
    expect(withJd).toHaveProperty('has_jd', true);
    expect(res.body.every(a => typeof a.has_jd === 'boolean')).toBe(true);
  });

  it('JD 是空字串或只有空白時 has_jd 為 false', async () => {
    const blank = await request(app)
      .post('/api/applications')
      .send({ company: 'BlankJD', position: 'Analyst' });
    await request(app)
      .put(`/api/applications/${blank.body.id}`)
      .send({ jd: '   \n  ' });

    const res = await request(app).get('/api/applications');
    expect(res.body.find(a => a.id === blank.body.id).has_jd).toBe(false);
  });
});

describe('審核中滿 14 天未回覆自動移到拒絕（CLA-34）', () => {
  const daysAgo = (n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const make = async (fields) => {
    const created = await request(app).post('/api/applications').send({ company: 'Stale', position: 'PM' });
    await request(app).put(`/api/applications/${created.body.id}`).send(fields);
    return created.body.id;
  };
  const listed = async (id) => (await request(app).get('/api/applications')).body.find(a => a.id === id);

  it('moves an active application with no reply after 14 days to rejected and marks it', async () => {
    const id = await make({ status: 'active', applied_at: daysAgo(14) });
    const item = await listed(id);
    expect(item.status).toBe('rejected');
    expect(item.auto_rejected).toBe(true);
    const saved = (await request(app).get(`/api/applications/${id}`)).body;
    expect(saved.status).toBe('rejected');
    expect(saved.replied_at).toBe('');
  });

  it('leaves applications under 14 days, with a reply, or without an applied date alone', async () => {
    const recent = await make({ status: 'active', applied_at: daysAgo(13) });
    const replied = await make({ status: 'active', applied_at: daysAgo(30), replied_at: daysAgo(2) });
    const noDate = await make({ status: 'active' });
    for (const id of [recent, replied, noDate]) {
      const item = await listed(id);
      expect(item.status).toBe('active');
      expect(item.auto_rejected).toBe(false);
    }
  });

  it('does not auto-move again after the user drags it back to active', async () => {
    const id = await make({ status: 'active', applied_at: daysAgo(20) });
    await listed(id);
    await request(app).put(`/api/applications/${id}`).send({ status: 'active' });
    const item = await listed(id);
    expect(item.status).toBe('active');
    expect(item.auto_rejected).toBe(false);
  });
});
