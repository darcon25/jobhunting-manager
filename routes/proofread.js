const express = require('express');
const router = express.Router();
const { complete, errorMessage } = require('../lib/llm');

const DOCS = ['resume', 'cover_letter'];
const TYPES = ['spelling', 'grammar'];

function buildPrompt(resume, coverLetter) {
  return `You are a meticulous proofreader for a job application.

Find ONLY spelling mistakes and clear grammar errors in the documents below. Do not rewrite sentences, do not change wording, tone, style, facts, numbers or formatting, and do not suggest improvements that are not errors. Product names, company names, tools, acronyms and other proper nouns are not errors. Ignore Markdown symbols.

For each error, "original" must be copied EXACTLY from the document — the shortest span that contains the error plus enough surrounding words to be unique — and "suggestion" is that same span with only the error fixed.

Return ONLY a single valid JSON object — no markdown, no explanation:
{
  "issues": [
    { "doc": "resume|cover_letter", "original": "exact text from the document", "suggestion": "corrected text", "type": "spelling|grammar", "reason": "short explanation in Traditional Chinese" }
  ]
}
Return {"issues": []} when there are no errors.

## resume:
${resume || '(empty)'}

## cover_letter:
${coverLetter || '(empty)'}`;
}

// Drop anything the UI could not apply safely: unknown fields, no-op suggestions,
// and "original" text that is not actually in the document.
function validIssues(raw, texts) {
  return (Array.isArray(raw) ? raw : [])
    .map(i => ({
      doc: String(i?.doc || ''),
      original: String(i?.original || ''),
      suggestion: String(i?.suggestion || ''),
      type: String(i?.type || ''),
      reason: String(i?.reason || '')
    }))
    .filter(i => DOCS.includes(i.doc) && TYPES.includes(i.type)
      && i.original && i.original !== i.suggestion
      && texts[i.doc].includes(i.original));
}

router.post('/', async (req, res) => {
  const resume = String(req.body?.resume || '');
  const coverLetter = String(req.body?.cover_letter || '');
  if (!resume.trim() && !coverLetter.trim()) {
    return res.status(400).json({ error: 'resume or cover_letter is required' });
  }

  try {
    const text = await complete({ prompt: buildPrompt(resume, coverLetter), maxTokens: 8192, effort: 'low' });
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return res.status(500).json({ error: 'AI 回傳格式不正確，請再試一次' });
    const issues = validIssues(JSON.parse(jsonMatch[0]).issues, { resume, cover_letter: coverLetter });
    res.json({ issues });
  } catch (err) {
    console.error('[proofread] failed:', err?.status || '', err?.message || err);
    res.status(500).json({ error: `拼字檢查失敗（${errorMessage(err)}），可以先略過直接匯出` });
  }
});

module.exports = router;
