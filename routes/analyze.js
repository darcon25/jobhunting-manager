const express = require('express');
const router = express.Router();
const { complete, errorMessage } = require('../lib/llm');
const { loadRules } = require('../lib/rules');

const LANGUAGES = ['auto', 'en', 'zh'];
const PROPER_NOUNS = 'Always keep proper nouns (product names, tools, company names, acronyms) in English.';

function keywordList(keywords) {
  return (keywords || [])
    .map(k => `${k.rank}. ${k.keyword}${k.master_evidence ? ` — evidence: ${k.master_evidence}` : ' — not in master resume, do not claim'}`)
    .join('\n');
}

const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// Keep only quotes that really are in their source, so the UI never shows a JD line
// the company did not write or a "proof" line the candidate did not write.
function normalizeKeywords(raw, masterMd, jd) {
  const master = squash(masterMd);
  const jdText = squash(jd);
  return (Array.isArray(raw) ? raw : []).slice(0, 5).map((k, i) => {
    const evidence = String(k?.master_evidence || '').trim();
    const quote = String(k?.jd_quote || '').trim();
    return {
      rank: Number(k?.rank) || i + 1,
      keyword: String(k?.keyword || '').trim(),
      jd_quote: quote && jdText.includes(squash(quote)) ? quote : '',
      master_evidence: evidence && master.includes(squash(evidence)) ? evidence : ''
    };
  }).filter(k => k.keyword);
}

// Blank any resume_anchor that is not word-for-word in the resume: the front end skips
// anchors it cannot find, but a stale one makes the legend claim "you edited this text".
function dropStaleAnchors(gapReport, resumeMd) {
  const haystack = squash(resumeMd);
  for (const list of [gapReport?.matched, gapReport?.missing]) {
    if (!Array.isArray(list)) continue;
    for (const g of list) {
      const anchor = String(g?.resume_anchor || '').trim();
      if (!anchor) continue;
      if (!haystack.includes(squash(anchor))) g.resume_anchor = '';
    }
  }
}

// Language rule shared by every writing call, so the resume and the cover letter
// can never disagree about the output language.
function languageRule(lang, subject) {
  if (lang === 'en') {
    return `Write ${subject} in English, REGARDLESS of the Job Description's language — even if the JD is written in Chinese. ${PROPER_NOUNS}`;
  }
  if (lang === 'zh') {
    return `Write ${subject} in Traditional Chinese as used in Taiwanese professional settings, REGARDLESS of the Job Description's language — even if the JD is written in English. ${PROPER_NOUNS}`;
  }
  return `Detect the primary language of the Job Description. Write ${subject} in that SAME language (English JD → English; Chinese JD → Traditional Chinese). ${PROPER_NOUNS}`;
}

function parseJson(text, label) {
  const match = String(text).match(/\{[\s\S]*\}/);
  if (!match) {
    console.warn(`[analyze] ${label}: no JSON in reply`);
    return null;
  }
  try {
    return JSON.parse(match[0]);
  } catch (e) {
    console.warn(`[analyze] ${label}: invalid JSON`, e.message);
    return null;
  }
}

function prioritiesPrompt({ jd, resume, target }) {
  return `You are a senior recruiter. Identify the 5 things this company cares about most in a candidate for the role below.

## Target: ${target}

## Job Description:
${jd}

## Candidate's master resume:
${resume}

## Instructions:
List the 5 priorities most important first (weigh the responsibilities and basic qualifications above the boilerplate). For each:
- "keyword": the priority in a few words, in the JD's own words
- "jd_quote": the single sentence or bullet from the Job Description it comes from, COPIED VERBATIM (word-for-word, same punctuation) so the app can find it
- "master_evidence": the single master-resume line that best proves it, COPIED VERBATIM, or "" if the master resume has nothing that proves it

Return ONLY this JSON — no markdown, no explanation:
{ "jd_keywords": [ { "rank": 1, "keyword": "...", "jd_quote": "...", "master_evidence": "..." } ] }`;
}

function gapPrompt({ jd, resume, target, lang, research }) {
  return `You are a senior HR consultant. Compare the candidate's master resume with the job description and say where they match and where they fall short.

## Target: ${target}

## Company Research:
Culture: ${research?.culture || 'Not provided'}
Vision: ${research?.vision || 'Not provided'}
Recent News: ${research?.news || 'Not provided'}
Additional Info: ${research?.manual_supplement || 'None'}

## Job Description:
${jd}

## Candidate's master resume:
${resume}

## Instructions:
- "matched": the candidate's strengths for this role; "why_valuable" says why it matters to THIS company, using the company research where it helps.
- "missing": what the JD asks for that the resume does not show, sorted critical first. "suggestion" is specific, actionable advice. Never treat invented experience as a fix.
- ${languageRule(lang, 'every "item", "why_valuable" and "suggestion"')}

Return ONLY this JSON — no markdown, no explanation:
{ "gap_report": {
  "matched": [ { "item": "...", "why_valuable": "..." } ],
  "missing": [ { "item": "...", "importance": "critical|important|nice-to-have", "suggestion": "..." } ]
} }`;
}

function resumePrompt({ jd, resume, target, lang, focus, gapReport, rules }) {
  const matched = (gapReport.matched || []).map(m => `- ${m.item}: ${m.why_valuable}`).join('\n');
  const missing = (gapReport.missing || []).map(m => `- ${m.item}`).join('\n');
  return `You are an expert resume writer. Rewrite the candidate's master resume into a resume tailored for the role below.

${languageRule(lang, 'the resume')}

## Target: ${target}

## Job Description:
${jd}

## Candidate's master resume (the only source of facts):
${resume}

## The company's top 5 priorities (most important first):
${focus || 'N/A'}

## Matched strengths to emphasise:
${matched || 'N/A'}

## Known gaps (do not fabricate these, just avoid drawing attention):
${missing || 'N/A'}

## How to write it
Use a clean, single-column, ATS-friendly Markdown layout: name as "#", sections as "##" (work experience, then any projects, education and certifications), each job as "###", bullets as "-". Do NOT include a Professional Summary, Objective or Skills section — the headline line under the name replaces them. In the education and certifications sections, write one item per bullet (never join several with ";") and keep every item at most 45 characters, e.g. "M.PM, Univ. of Wollongong (2009–2010)" or "Claude Code in Action" — they are printed two per line, and one longer item turns the whole section back into a single column. Reverse-chronological work experience. Every bullet starts with a strong action verb.
${rules.screening}
${rules.focus}
${rules.length}

## Rules you must not break
${rules.facts}

Return ONLY the resume Markdown — no preamble, no explanation.`;
}

function anchorsPrompt({ gapReport, tailoredResume }) {
  const matched = (gapReport.matched || []).map((m, i) => `${i}. ${m.item}`).join('\n');
  const missing = (gapReport.missing || []).map((m, i) => `${i}. ${m.item} (${m.importance})`).join('\n');
  return `Link each item of a gap report to the line of the tailored resume that speaks to it, so the candidate can jump straight to it.

## Tailored resume:
${tailoredResume}

## Matched strengths:
${matched || 'None'}

## Missing items:
${missing || 'None'}

## Instructions:
- "resume_anchor" MUST be copied word-for-word (verbatim) from the tailored resume — do NOT paraphrase, summarise or re-punctuate it, or the app cannot locate it. Prefer one full bullet or sentence.
- For every missing item also set "coverage":
  - "addressed"     the tailored resume already speaks to this gap convincingly
  - "partial"       it is touched on but underplayed and worth strengthening
  - "not_addressed" the resume genuinely cannot support this (resume_anchor is "")
  and "suggested_section": the resume heading where it would belong, e.g. "Work Experience — Company A" or "Skills".

Return ONLY this JSON, one entry per item, keyed by its number — no markdown, no explanation:
{ "matched": [ { "index": 0, "resume_anchor": "..." } ],
  "missing": [ { "index": 0, "coverage": "addressed|partial|not_addressed", "resume_anchor": "...", "suggested_section": "..." } ] }`;
}

function mergeAnchors(gapReport, anchors) {
  for (const kind of ['matched', 'missing']) {
    const items = gapReport[kind] || [];
    for (const a of (Array.isArray(anchors?.[kind]) ? anchors[kind] : [])) {
      const item = items[Number(a?.index)];
      if (!item) continue;
      item.resume_anchor = String(a.resume_anchor || '');
      if (kind === 'missing') {
        if (a.coverage) item.coverage = a.coverage;
        if (a.suggested_section) item.suggested_section = a.suggested_section;
      }
    }
  }
}

function coverLetterPrompt({ jd, target, lang, focus, gapReport, tailoredResume }) {
  const matched = (gapReport.matched || []).map(m => `- ${m.item}: ${m.why_valuable}`).join('\n');
  return `You are an expert career writer. Write a cover letter for the application below.

${languageRule(lang, 'the cover letter')}

## Target: ${target}

## Job Description:
${jd}

## Candidate's tailored resume (the only source of facts):
${tailoredResume}

## The company's top 5 priorities (most important first):
${focus || 'N/A'}

## Matched strengths:
${matched || 'N/A'}

## Instructions:
The reader will have the resume open next to this letter, so do NOT restate it: no bullet lists, no list of platforms, numbers or duties already in the resume. Instead say what the resume cannot: why this company and role, and the one or two threads that connect the candidate's background to it (e.g. having worked on both sides of a relationship, or knowing the company already). Mention at most one or two concrete facts as proof. Do NOT write a generic template.
Keep the body (between the greeting and the sign-off) to about 200-250 words in three short paragraphs: (1) the role and why the candidate fits, (2) the connecting thread with one or two proof points, (3) a short close that answers a requirement from the JD the resume does not show (e.g. time zones, travel). Use only facts from the tailored resume.

Return ONLY the cover letter in Markdown — no preamble, no explanation.`;
}

router.post('/', async (req, res) => {
  const { resume, jd, company, position, company_research, output_language } = req.body;
  if (!resume || !jd) return res.status(400).json({ error: 'resume and jd are required' });

  const lang = LANGUAGES.includes(output_language) ? output_language : 'auto';
  const target = `${company || 'Unknown'} — ${position || 'Unknown'}`;

  // CLA-32: one call per job instead of one call doing everything inside a JSON string.
  const ask = (prompt, maxTokens = 8192) => complete({ prompt, maxTokens, effort: 'high' });

  try {
    const [prioritiesText, gapText] = await Promise.all([
      ask(prioritiesPrompt({ jd, resume, target })),
      ask(gapPrompt({ jd, resume, target, lang, research: company_research }))
    ]);
    const jdKeywords = normalizeKeywords(parseJson(prioritiesText, 'priorities')?.jd_keywords, resume, jd);
    const gapReport = parseJson(gapText, 'gap_report')?.gap_report || {};
    gapReport.matched = Array.isArray(gapReport.matched) ? gapReport.matched : [];
    gapReport.missing = Array.isArray(gapReport.missing) ? gapReport.missing : [];
    const focus = keywordList(jdKeywords);

    const tailoredResume = await ask(resumePrompt({ jd, resume, target, lang, focus, gapReport, rules: loadRules() }), 16000);
    if (!tailoredResume) return res.status(500).json({ error: 'AI 沒有產出履歷，請再試一次' });

    const [anchorsText, coverLetter] = await Promise.all([
      ask(anchorsPrompt({ gapReport, tailoredResume })),
      ask(coverLetterPrompt({ jd, target, lang, focus, gapReport, tailoredResume }))
    ]);
    mergeAnchors(gapReport, parseJson(anchorsText, 'anchors'));
    dropStaleAnchors(gapReport, tailoredResume);

    res.json({
      jd_keywords: jdKeywords,
      gap_report: gapReport,
      tailored_resume: tailoredResume,
      cover_letter: coverLetter
    });
  } catch (err) {
    // 沒有這行，任何非 API 的例外（例如程式碼自己的 TypeError）都會被包成
    // 「Claude API 呼叫失敗」而查不出真因——2026-09-16 就卡在這裡。
    console.error('[analyze] failed:', err?.status || '', err?.message || err, err?.stack);
    res.status(500).json({ error: errorMessage(err) });
  }
});

module.exports = router;
