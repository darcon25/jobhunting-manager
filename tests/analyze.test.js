const request = require('supertest');
const path = require('path');

process.env.RESUME_PATH = path.join(__dirname, 'fixtures/mock-resume.md');
process.env.ANTHROPIC_API_KEY = 'test-key';

// CLA-32: analyze is split into one call per job, two of which run in parallel,
// so the mock answers by which job the prompt asks for rather than by call order.
const mockReplies = {};
const mockPrompts = [];

function mockTaskOf(prompt) {
  if (prompt.includes('"jd_keywords"')) return 'priorities';
  if (prompt.includes('"gap_report"')) return 'gap';
  if (prompt.includes('Return ONLY the resume Markdown')) return 'resume';
  if (prompt.includes('Link each item of a gap report')) return 'anchors';
  if (prompt.includes('Return ONLY the cover letter')) return 'cover';
  return 'unknown';
}

const mockDefaults = {
  priorities: { jd_keywords: [] },
  gap: { gap_report: { matched: [{ item: 'Project Management', why_valuable: 'Core requirement' }], missing: [{ item: 'ML experience', importance: 'important', suggestion: 'Take a course' }] } },
  resume: '# Tailored Resume\n\n## Experience\n- Led things',
  anchors: { matched: [], missing: [] },
  cover: 'Dear Hiring Manager,\n\nParagraph 1...\n\nSincerely,\nJane'
};

jest.mock('@anthropic-ai/sdk', () => jest.fn().mockImplementation(() => ({
  messages: {
    create: jest.fn((params) => {
      const prompt = params.messages[0].content;
      mockPrompts.push(prompt);
      const task = mockTaskOf(prompt);
      const reply = task in mockReplies ? mockReplies[task] : mockDefaults[task];
      return Promise.resolve({ content: [{ text: typeof reply === 'string' ? reply : JSON.stringify(reply) }] });
    })
  }
})));

const app = require('../server');
const promptFor = (task) => mockPrompts.find(p => mockTaskOf(p) === task);

beforeEach(() => {
  for (const k of Object.keys(mockReplies)) delete mockReplies[k];
  mockPrompts.length = 0;
});

const send = (extra = {}) => request(app).post('/api/analyze').send({
  resume: '# My Resume', jd: 'We need a PM', company: 'Acme', position: 'PM', ...extra
});

describe('POST /api/analyze', () => {
  it('returns priorities, gap report, resume and cover letter — and no company_fit', async () => {
    const res = await send();
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('jd_keywords');
    expect(res.body.gap_report).toHaveProperty('matched');
    expect(res.body.gap_report).toHaveProperty('missing');
    expect(res.body.tailored_resume).toContain('Tailored Resume');
    expect(res.body.cover_letter).toContain('Dear Hiring Manager');
    expect(res.body).not.toHaveProperty('company_fit');
  });

  it('splits the work into five focused calls', async () => {
    await send();
    expect(mockPrompts.map(mockTaskOf).sort()).toEqual(['anchors', 'cover', 'gap', 'priorities', 'resume']);
  });

  it('writes the resume and cover letter as plain text, not inside JSON', async () => {
    await send();
    expect(promptFor('resume')).not.toMatch(/Return ONLY (a single valid )?JSON/);
    expect(promptFor('cover')).not.toMatch(/Return ONLY (a single valid )?JSON/);
  });

  it('feeds the priorities and gap report into the resume call', async () => {
    mockReplies.priorities = { jd_keywords: [{ rank: 1, keyword: 'ODM management', jd_quote: '', master_evidence: '' }] };
    await send();
    expect(promptFor('resume')).toContain('ODM management');
    expect(promptFor('resume')).toContain('Project Management');
  });

  it('feeds the tailored resume into the anchors and cover-letter calls', async () => {
    mockReplies.resume = '# R\n- Governed ODM execution and NRE budgets';
    await send();
    expect(promptFor('anchors')).toContain('Governed ODM execution');
    expect(promptFor('cover')).toContain('Governed ODM execution');
  });

  it('asks for a short cover letter that does not restate the resume', async () => {
    await send();
    const prompt = promptFor('cover');
    expect(prompt).toMatch(/do NOT restate it/);
    expect(prompt).toMatch(/no bullet lists/);
    expect(prompt).toMatch(/200-250 words/);
  });

  it('returns 500 when the resume call comes back empty', async () => {
    mockReplies.resume = '';
    const res = await send();
    expect(res.status).toBe(500);
  });

  it('returns 400 when resume or jd is missing', async () => {
    const res = await request(app).post('/api/analyze').send({ resume: 'my resume' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/analyze — 履歷放寬到兩頁（CLA-32）', () => {
  it('aims for about two pages and drops the one-page hard limits', async () => {
    await send();
    const prompt = promptFor('resume');
    expect(prompt).toMatch(/two A4 pages/);
    expect(prompt).not.toMatch(/ONE A4 page/);
    expect(prompt).not.toMatch(/100 characters/);
  });

  it('collapses the pre-2012 Project Specialist roles into one line', async () => {
    await send();
    const prompt = promptFor('resume');
    expect(prompt).toMatch(/more than 10 years ago/);
    expect(prompt).toMatch(/ONE single line under "### Earlier Experience"/);
  });

  it('caps the bullets per role', async () => {
    await send();
    const prompt = mockPrompts.find(p => mockTaskOf(p) === 'resume');
    expect(prompt).toMatch(/most recent role 4-5/);
    expect(prompt).toMatch(/the next one 3/);
    expect(prompt).not.toMatch(/Bullets per role: [A-Z][a-z]+ [A-Z]/);
    expect(prompt).toMatch(/no nested sub-bullets/);
  });

  it('drops the summary and Skills sections and keeps education / certification items short for two columns', async () => {
    await send();
    const prompt = mockPrompts.find(p => mockTaskOf(p) === 'resume');
    expect(prompt).toMatch(/Do NOT include a Professional Summary, Objective or Skills section/);
    expect(prompt).toMatch(/at most 45 characters/);
  });

  it('never rewrites a long resume a second time', async () => {
    mockReplies.resume = '# R\n## Work Experience\n- ' + 'x'.repeat(6000);
    const res = await send();
    expect(res.status).toBe(200);
    expect(mockPrompts.filter(p => mockTaskOf(p) === 'resume')).toHaveLength(1);
    expect(res.body.tailored_resume).toContain('x'.repeat(6000));
  });
});

describe('POST /api/analyze — 缺口報告對應到履歷', () => {
  it('asks for verbatim anchors, coverage and suggested_section', async () => {
    await send();
    const prompt = promptFor('anchors');
    expect(prompt).toContain('coverage');
    expect(prompt).toContain('resume_anchor');
    expect(prompt).toContain('suggested_section');
    expect(prompt).toMatch(/verbatim|word-for-word/i);
  });

  it('merges anchors into the gap report and blanks ones not in the resume', async () => {
    mockReplies.gap = { gap_report: {
      matched: [{ item: 'ODM management', why_valuable: 'core' }],
      missing: [
        { item: 'BMC/BIOS bring-up', importance: 'critical', suggestion: 'name the milestones' },
        { item: 'PMP', importance: 'nice-to-have', suggestion: 'consider PMP' }
      ]
    } };
    mockReplies.resume = '# R\n- Governed ODM execution and NRE budgets\n- Coordinated Hardware, Software, Firmware teams';
    mockReplies.anchors = {
      matched: [{ index: 0, resume_anchor: 'Governed ODM execution and NRE budgets' }],
      missing: [
        { index: 0, coverage: 'partial', resume_anchor: 'Coordinated Hardware, Software, Firmware teams', suggested_section: 'Work Experience — Acme' },
        { index: 1, coverage: 'not_addressed', resume_anchor: 'Holds a PMP certificate', suggested_section: 'Education' }
      ]
    };
    const res = await send();
    const [m0, m1] = res.body.gap_report.missing;
    expect(res.body.gap_report.matched[0].resume_anchor).toContain('ODM execution');
    expect(m0.coverage).toBe('partial');
    expect(m0.resume_anchor).toContain('Firmware');
    expect(m1.coverage).toBe('not_addressed');
    expect(m1.resume_anchor).toBe('');
    expect(m1.suggested_section).toBe('Education');
  });

  it('still returns the resume when the gap report reply is not valid JSON', async () => {
    mockReplies.gap = 'sorry, no json';
    const res = await send();
    expect(res.status).toBe(200);
    expect(res.body.gap_report).toEqual({ matched: [], missing: [] });
    expect(res.body.tailored_resume).toContain('Tailored Resume');
  });
});

describe('POST /api/analyze — 公司最看重的五件事（CLA-26 / CLA-32）', () => {
  const MASTER = '# Jane Chen\n\n## Work Experience\n- Managed Acme and Globex ODM execution\n- Assessed 200-300 PCRs per generation';
  const JD = 'Sr. Hardware TPM.\n- Drive ODM partners through NPI.\n- Own RFQ and engineering change.';

  it('asks for 5 ranked priorities, each with a verbatim JD quote and master-resume line', async () => {
    await send({ resume: MASTER, jd: JD });
    const prompt = promptFor('priorities');
    expect(prompt).toMatch(/5 things this company cares about most/);
    expect(prompt).toMatch(/most important first/i);
    expect(prompt).toContain('"jd_quote"');
    expect(prompt).toContain('"master_evidence"');
    expect(prompt).toMatch(/VERBATIM/);
  });

  it('keeps only quotes that are really in the JD and the master resume', async () => {
    mockReplies.priorities = { jd_keywords: [
      { rank: 1, keyword: 'ODM management', jd_quote: 'Drive ODM partners through NPI.', master_evidence: 'Managed Acme and Globex ODM execution' },
      { rank: 2, keyword: 'RFQ', jd_quote: 'Lead all RFQ negotiations.', master_evidence: 'Co-led RFQ package preparation' }
    ] };
    const res = await send({ resume: MASTER, jd: JD });
    expect(res.body.jd_keywords).toEqual([
      { rank: 1, keyword: 'ODM management', jd_quote: 'Drive ODM partners through NPI.', master_evidence: 'Managed Acme and Globex ODM execution' },
      { rank: 2, keyword: 'RFQ', jd_quote: '', master_evidence: '' }
    ]);
  });

  it('puts the truthfulness rule in the resume prompt', async () => {
    await send({ resume: MASTER, jd: JD });
    expect(promptFor('resume')).toMatch(/ONLY facts that appear in the master resume/);
    expect(promptFor('resume')).toContain(MASTER);
  });
});

describe('POST /api/analyze — AI 篩選／HR／hiring manager 三關（CLA-28）', () => {
  it('puts the screening rule in the resume prompt', async () => {
    await send({ jd: 'Program Manager, NPI, 10+ years' });
    const prompt = promptFor('resume');
    expect(prompt).toMatch(/headline/i);
    expect(prompt).toMatch(/JD's job title/);
    expect(prompt).toMatch(/years of experience/);
    expect(prompt).toMatch(/Never copy a qualification from the JD/);
    expect(prompt).toMatch(/spelled out/i);
    expect(prompt).toMatch(/result first/i);
  });
});

describe('POST /api/analyze — 輸出語言', () => {
  it('forces English on every writing call for a Chinese JD when output_language is "en"', async () => {
    await send({ jd: '我們正在尋找一位資深技術專案經理。', output_language: 'en' });
    expect(promptFor('resume')).toContain('the resume in English, REGARDLESS');
    expect(promptFor('cover')).toContain('the cover letter in English, REGARDLESS');
    expect(promptFor('gap')).toContain('in English, REGARDLESS');
  });

  it('falls back to following the JD when output_language is absent or invalid', async () => {
    await send({ output_language: 'klingon' });
    expect(promptFor('resume')).toContain('Detect the primary language');
    expect(promptFor('cover')).toContain('Detect the primary language');
  });
});

describe('POST /api/analyze — 自訂分析規則', () => {
  it('resume prompt 使用 rules.md 的自訂 Length 段', async () => {
    const fs = require('fs');
    const os = require('os');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jm-analyze-rules-'));
    const prev = process.env.RULES_PATH;
    process.env.RULES_PATH = path.join(dir, 'rules.md');
    fs.writeFileSync(process.env.RULES_PATH, '## Length\nCUSTOM-LENGTH-RULE\n');
    try {
      await send();
      expect(promptFor('resume')).toContain('CUSTOM-LENGTH-RULE');
      expect(promptFor('resume')).toMatch(/Use ONLY facts that appear in the master resume/);
    } finally {
      process.env.RULES_PATH = prev;
    }
  });
});
