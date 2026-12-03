const request = require('supertest');
const path = require('path');
const fs = require('fs');

process.env.ANTHROPIC_API_KEY = 'test-key';

const mockReport = {
  first_impression: {
    positioning: 'Hardware NPI program manager moving toward AI tooling',
    seniority_clarity: 'Advisory level is clear from titles',
    top_strength: '15+ years ODM and brand-side NPI',
    biggest_blocker: 'Almost no quantified results',
    open_questions: ['How large were the budgets he owned?']
  },
  jd_breakdown: {
    must_have: ['Program management experience'],
    strongly_preferred: ['Server hardware background'],
    nice_to_have: ['Kickstarter experience'],
    implicit: ['Comfortable with cross-timezone ODM coordination'],
    hr_looks_for: ['Budget ownership', 'Team size', 'Platform launches', 'Vendor management', 'Escalation handling']
  },
  evidence_gaps: [
    {
      jd_requirement: 'Own NPI budget',
      resume_evidence: 'Planned NPI material and sample budgets',
      strength: '🟡',
      problem: 'No budget size given',
      suggestion: 'Add the annual budget figure'
    }
  ],
  content_triage: [
    { section: 'Acme Corp', action: '🔥', reason: 'Closest match to the JD' },
    { section: 'Financial Law degree', action: '↓', reason: 'Low relevance to this role' }
  ],
  hidden_value: ['Built internal IT tooling — relevant but underplayed'],
  weak_bullets: [
    {
      original: 'Managed ODM execution, audited NRE budgets for cost-saving initiatives',
      why_weak: 'No outcome, no scale',
      hr_question: 'How much was saved?',
      missing_evidence: 'Cost saved, number of ODMs',
      rewrite: 'Audited NRE budgets across N ODMs, cutting cost by 【需要補充：金額或百分比】'
    }
  ],
  data_to_collect: [
    '【需要補充：Acme NPI 年度預算規模】',
    '【需要補充：NRE 稽核省下的成本金額或百分比】',
    '【需要補充：Widgetly Kickstarter 募資金額與支持者數】'
  ],
  ats_keywords: [
    { keyword: 'NPI', status: '🟢', note: 'Appears in the summary' },
    { keyword: 'Stakeholder management', status: '🟡', note: 'Experience exists but not stated' },
    { keyword: 'Agile', status: '🔴', note: 'Absent from the resume' }
  ],
  scores: {
    overall: 72,
    jd_match: 68,
    first_impression: 65,
    evidence_strength: 55,
    ats: 78
  }
};

let mockAiText = JSON.stringify(mockReport);
let mockCallCount = 0;

jest.mock('@anthropic-ai/sdk', () => {
  return jest.fn().mockImplementation(() => ({
    messages: {
      create: jest.fn(() => {
        mockCallCount += 1;
        return Promise.resolve({ content: [{ text: mockAiText }] });
      })
    }
  }));
});

const app = require('../server');

const tmpDir = path.join(__dirname, 'fixtures/tmp-health');
const tmpResume = path.join(tmpDir, 'resume.md');
const healthFile = path.join(tmpDir, 'resume-health.json');

const validBody = {
  jd: 'Program Manager. Own NPI budget, manage ODM execution, drive platform launches.',
  company: 'Nebius',
  position: 'Program Manager'
};

const previousResult = {
  checked_at: '2026-08-15T09:12:00+08:00',
  target: { company: 'Nebius', position: 'Program Manager' },
  scores: { overall: 61, jd_match: 58, first_impression: 60, evidence_strength: 42, ats: 62 },
  previous: null,
  report: { data_to_collect: ['old item'] }
};

beforeEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });
  fs.writeFileSync(tmpResume, '# Jane Chen\n\n- Planned NPI material and sample budgets\n', 'utf-8');
  process.env.RESUME_PATH = tmpResume;
  mockAiText = JSON.stringify(mockReport);
  mockCallCount = 0;
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  process.env.RESUME_PATH = path.join(__dirname, 'fixtures/mock-resume.md');
});

describe('POST /api/health', () => {
  it('returns 400 when jd is missing', async () => {
    const res = await request(app).post('/api/health').send({ company: 'Nebius' });

    expect(res.status).toBe(400);
    expect(mockCallCount).toBe(0);
  });

  it('returns 400 without calling the AI when the master resume is blank', async () => {
    fs.writeFileSync(tmpResume, '   \n', 'utf-8');

    const res = await request(app).post('/api/health').send(validBody);

    expect(res.status).toBe(400);
    expect(mockCallCount).toBe(0);
  });

  it('returns the full report and writes it to disk', async () => {
    const res = await request(app).post('/api/health').send(validBody);

    expect(res.status).toBe(200);
    for (const key of [
      'first_impression', 'jd_breakdown', 'evidence_gaps', 'content_triage',
      'hidden_value', 'weak_bullets', 'data_to_collect', 'ats_keywords'
    ]) {
      expect(res.body.report).toHaveProperty(key);
    }
    expect(res.body.scores.evidence_strength).toBe(55);
    expect(res.body.target).toEqual({ company: 'Nebius', position: 'Program Manager' });

    const saved = JSON.parse(fs.readFileSync(healthFile, 'utf-8'));
    expect(saved.scores.overall).toBe(72);
    expect(saved.report.data_to_collect).toHaveLength(3);
  });

  it('carries the earlier scores forward as previous', async () => {
    fs.writeFileSync(healthFile, JSON.stringify(previousResult), 'utf-8');

    const res = await request(app).post('/api/health').send(validBody);

    expect(res.status).toBe(200);
    expect(res.body.previous.scores.evidence_strength).toBe(42);
    expect(res.body.previous.checked_at).toBe('2026-08-15T09:12:00+08:00');
    expect(res.body.previous.target).toEqual({ company: 'Nebius', position: 'Program Manager' });
    expect(res.body.previous).not.toHaveProperty('report');
  });

  it('sets previous to null on the first ever check', async () => {
    const res = await request(app).post('/api/health').send(validBody);

    expect(res.status).toBe(200);
    expect(res.body.previous).toBeNull();
  });

  it('keeps the earlier result intact when the AI returns unparseable output', async () => {
    fs.writeFileSync(healthFile, JSON.stringify(previousResult), 'utf-8');
    mockAiText = 'Sorry, I cannot help with that.';

    const res = await request(app).post('/api/health').send(validBody);

    expect(res.status).toBe(500);
    const stillThere = JSON.parse(fs.readFileSync(healthFile, 'utf-8'));
    expect(stillThere.scores.overall).toBe(61);
  });
});

describe('GET /api/health', () => {
  it('returns a null report when no check has been run', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.report).toBeNull();
  });

  it('returns the stored result when one exists', async () => {
    fs.writeFileSync(healthFile, JSON.stringify(previousResult), 'utf-8');

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.scores.overall).toBe(61);
    expect(res.body.report.data_to_collect).toEqual(['old item']);
  });
});
