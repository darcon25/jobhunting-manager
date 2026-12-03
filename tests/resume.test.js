const request = require('supertest');
const path = require('path');
const fs = require('fs');

process.env.RESUME_PATH = path.join(__dirname, 'fixtures/mock-resume.md');

const app = require('../server');

describe('GET /api/resume', () => {
  it('returns resume content as string', async () => {
    const res = await request(app).get('/api/resume');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('content');
    expect(res.body.content).toContain('Mock Resume');
  });

  it('returns 404 when file does not exist', async () => {
    process.env.RESUME_PATH = '/nonexistent/path.md';
    const res = await request(app).get('/api/resume');
    expect(res.status).toBe(404);
    process.env.RESUME_PATH = path.join(__dirname, 'fixtures/mock-resume.md');
  });
});

describe('PUT /api/resume', () => {
  const tmpDir = path.join(__dirname, 'fixtures/tmp-resume');
  const tmpResume = path.join(tmpDir, 'resume.md');
  const backupDir = path.join(tmpDir, 'resume-backups');

  beforeEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.writeFileSync(tmpResume, '# Old Resume\n', 'utf-8');
    process.env.RESUME_PATH = tmpResume;
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    process.env.RESUME_PATH = path.join(__dirname, 'fixtures/mock-resume.md');
  });

  it('writes new content to the resume file', async () => {
    const res = await request(app)
      .put('/api/resume')
      .send({ content: '# New Resume\n\n- Added a project\n' });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(fs.readFileSync(tmpResume, 'utf-8')).toContain('Added a project');
  });

  it('backs up the previous version before overwriting', async () => {
    const res = await request(app)
      .put('/api/resume')
      .send({ content: '# New Resume\n' });

    expect(res.body.backup).toMatch(/^resume-\d{8}-\d{6}\.md$/);
    const backup = fs.readFileSync(path.join(backupDir, res.body.backup), 'utf-8');
    expect(backup).toBe('# Old Resume\n');
  });

  it('rejects empty content without touching the file', async () => {
    const res = await request(app).put('/api/resume').send({ content: '   ' });

    expect(res.status).toBe(400);
    expect(fs.readFileSync(tmpResume, 'utf-8')).toBe('# Old Resume\n');
    expect(fs.existsSync(backupDir)).toBe(false);
  });

  it('rejects a missing content field', async () => {
    const res = await request(app).put('/api/resume').send({});

    expect(res.status).toBe(400);
    expect(fs.readFileSync(tmpResume, 'utf-8')).toBe('# Old Resume\n');
  });
});

describe('GET /api/resume/example', () => {
  it('returns the example master resume for a fake person', async () => {
    const res = await request(app).get('/api/resume/example');
    expect(res.status).toBe(200);
    expect(res.body.content).toMatch(/^# Jane Chen/);
    expect(res.body.content).toContain('## Work Experience');
    expect(res.body.content).toContain('## Skills');
  });
});
