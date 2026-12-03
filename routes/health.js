const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const { complete, errorMessage } = require('../lib/llm');

function resolveResumePath() {
  return process.env.RESUME_PATH || path.join(__dirname, '../data/resume.md');
}

function resolveHealthPath() {
  return path.join(path.dirname(resolveResumePath()), 'resume-health.json');
}

function readHealth() {
  try {
    return JSON.parse(fs.readFileSync(resolveHealthPath(), 'utf-8'));
  } catch (err) {
    return null;
  }
}

function localIso(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T` +
    `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` +
    `${sign}${p(Math.floor(abs / 60))}:${p(abs % 60)}`;
}

function buildPrompt({ resume, jd, company, position }) {
  return `You are a senior recruiter, hiring manager, and ATS resume consultant with 10+ years of experience.

Audit the candidate's MASTER RESUME against the target job description. Return ONLY a single valid JSON object — no markdown fences, no explanation.

## Your job
Diagnose only. Do NOT rewrite the resume — a separate tool handles tailoring. Your value is telling the candidate exactly what evidence is missing and what data they must go find.

## Hard rules
- NEVER invent numbers, metrics, or achievements. If a claim needs data the resume does not contain, mark it as 【需要補充：what to look up】.
- Judge what this specific role would actually hire for. Do not treat every past experience as equally important.
- Where a result cannot be quantified, suggest alternative evidence: project complexity, scope of responsibility, stakeholders, processes established, adoption, or representative work.
- Prefer quantifiable angles such as revenue, cost, growth rate, conversion, customer count, budget, ROI, efficiency, time saved, team size, headcount managed, project scale, output volume, users, ranking, attainment rate, and before/after deltas.
- Only recommend an ATS keyword if the candidate's real experience supports it. Never stuff keywords.

## Language
Write all analysis and commentary in Traditional Chinese (Taiwan). Keep proper nouns, tool names, job titles, and ATS keywords in English.

## Target: ${company || 'Unknown'} — ${position || 'Unknown'}

## Job Description:
${jd}

## Master Resume:
${resume}

Return exactly this JSON structure:
{
  "first_impression": {
    "positioning": "HR 第一眼會把這位候選人定位成什麼人才",
    "seniority_clarity": "職業定位與 seniority 是否清楚，並說明原因",
    "top_strength": "最有競爭力的優勢",
    "biggest_blocker": "最影響取得面試的問題",
    "open_questions": ["HR 看完後仍會有的關鍵疑問"]
  },
  "jd_breakdown": {
    "must_have": ["錄用必要條件"],
    "strongly_preferred": ["重要加分條件"],
    "nice_to_have": ["非決定性條件"],
    "implicit": ["JD 未明說，但可由職責與用語推測的能力、經驗或人格特質"],
    "hr_looks_for": ["HR 最先尋找的 5 項履歷證據，剛好 5 項"]
  },
  "evidence_gaps": [
    {
      "jd_requirement": "JD 的某項要求",
      "resume_evidence": "母版履歷中的相關經驗，沒有就寫「無」",
      "strength": "🟢 有明確經驗與成果證據 / 🟡 有相關經驗但證據不足 / 🔴 沒有證據，只填這三個 emoji 其中一個",
      "problem": "主要問題",
      "suggestion": "具體改善建議"
    }
  ],
  "content_triage": [
    {
      "section": "母版履歷中的段落或條目",
      "action": "🔥 放大 / ⭐ 保留 / ↓ 縮小 / ❌ 刪除，只填這四個 emoji 其中一個",
      "reason": "為什麼"
    }
  ],
  "hidden_value": ["其實有價值、但母版目前沒有寫出來的經驗"],
  "weak_bullets": [
    {
      "original": "原始 bullet 原文",
      "why_weak": "為什麼弱",
      "hr_question": "HR 會產生什麼疑問",
      "missing_evidence": "缺少什麼證據",
      "rewrite": "在現有資訊下可以如何改寫，缺數字處用【需要補充：＿＿】標記"
    }
  ],
  "data_to_collect": ["【需要補充：＿＿】格式的清單，列出候選人該回去查找的數據或證據"],
  "ats_keywords": [
    {
      "keyword": "JD 最重要的關鍵字，共 10 個，涵蓋技能、工具、方法論、職能與產業用語",
      "status": "🟢 履歷已自然出現 / 🟡 經驗可能支持但未明確寫出 / 🔴 履歷完全缺少，只填這三個 emoji 其中一個",
      "note": "說明"
    }
  ],
  "scores": {
    "overall": 0,
    "jd_match": 0,
    "first_impression": 0,
    "evidence_strength": 0,
    "ats": 0
  }
}

"weak_bullets" must contain the 5 weakest bullets. All "scores" are integers 0-100 judging the MASTER RESUME as it stands today.`;
}

router.get('/', (req, res) => {
  const stored = readHealth();
  if (!stored) return res.json({ report: null });
  res.json(stored);
});

router.post('/', async (req, res) => {
  const { jd, company, position } = req.body || {};
  if (typeof jd !== 'string' || jd.trim() === '') {
    return res.status(400).json({ error: 'jd is required' });
  }

  let resume;
  try {
    resume = fs.readFileSync(resolveResumePath(), 'utf-8');
  } catch (err) {
    return res.status(400).json({ error: '找不到母版履歷，請先在「✎ 母版履歷」建立內容' });
  }
  if (resume.trim() === '') {
    return res.status(400).json({ error: '母版履歷是空的，請先填入內容再健檢' });
  }

  try {
    const text = await complete({ prompt: buildPrompt({ resume, jd, company, position }), maxTokens: 16000, effort: 'high' });
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return res.status(500).json({ error: 'AI returned invalid format' });

    let report;
    try {
      report = JSON.parse(jsonMatch[0]);
    } catch (err) {
      return res.status(500).json({ error: 'AI returned invalid format' });
    }

    const scores = report.scores || {};
    delete report.scores;

    const prior = readHealth();
    const result = {
      checked_at: localIso(),
      target: { company: company || null, position: position || null },
      scores,
      previous: prior && prior.scores
        ? { checked_at: prior.checked_at, target: prior.target, scores: prior.scores }
        : null,
      report
    };

    fs.writeFileSync(resolveHealthPath(), JSON.stringify(result, null, 2), 'utf-8');
    res.json(result);
  } catch (err) {
    console.error('[health] failed:', err?.code || err?.status || '', err?.message || err);
    res.status(500).json({ error: errorMessage(err) });
  }
});

module.exports = router;
