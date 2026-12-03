const express = require('express');
const router = express.Router();
const { complete, errorMessage } = require('../lib/llm');

const TARGETS = ['zh', 'en'];

function buildPrompt({ resume, cover_letter, target }) {
  const intro = target === 'en'
    ? `You are a professional bilingual (Traditional Chinese↔English) career editor for the international job market.

Rewrite the resume and cover letter below into fluent, natural professional English. This is a LOCALIZED REWRITE, not a literal translation — prioritize readability and idiomatic phrasing that reads as if originally written in English. Keep proper nouns (product names, tool names, company names, acronyms) in English. Preserve the resume's section structure and the cover letter's three-paragraph structure.`
    : `You are a professional bilingual (English↔Traditional Chinese) career editor for the Taiwan job market.

Rewrite the resume and cover letter below into fluent, natural Traditional Chinese used in Taiwanese professional settings. This is a LOCALIZED REWRITE, not a literal translation — prioritize readability and idiomatic phrasing. Keep proper nouns (product names, tool names, company names, acronyms) in English. Preserve the resume's section structure and the cover letter's three-paragraph structure.`;

  const outputLabel = target === 'en' ? 'English' : 'Traditional Chinese';
  const sourceLabel = target === 'en' ? 'Traditional Chinese' : 'English';

  return `${intro}

Return ONLY a single valid JSON object — no markdown, no explanation:
{
  "tailored_resume": "the resume rewritten in ${outputLabel} Markdown",
  "cover_letter": "the cover letter rewritten in ${outputLabel} Markdown"
}

## Resume (${sourceLabel}):
${resume}

## Cover Letter (${sourceLabel}):
${cover_letter}`;
}

router.post('/', async (req, res) => {
  const { resume, cover_letter, target = 'zh' } = req.body;
  if (!resume || !cover_letter) {
    return res.status(400).json({ error: 'resume and cover_letter are required' });
  }
  if (!TARGETS.includes(target)) {
    return res.status(400).json({ error: `target must be one of: ${TARGETS.join(', ')}` });
  }

  try {
    const text = await complete({ prompt: buildPrompt({ resume, cover_letter, target }), maxTokens: 16000, effort: 'high' });
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return res.status(500).json({ error: 'AI returned invalid format' });

    const localized = JSON.parse(jsonMatch[0]);
    res.json(localized);
  } catch (err) {
    console.error('[localize] failed:', err?.code || err?.status || '', err?.message || err);
    res.status(500).json({ error: errorMessage(err) });
  }
});

module.exports = router;
