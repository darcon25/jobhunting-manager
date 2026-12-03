const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');

function resolveResumePath() {
  return process.env.RESUME_PATH || path.join(__dirname, '../data/resume.md');
}

function timestamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-` +
    `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

router.get('/example', (req, res) => {
  try {
    res.json({ content: fs.readFileSync(path.join(__dirname, '../data/resume.example.md'), 'utf-8') });
  } catch (err) {
    res.status(404).json({ error: 'Example resume not found' });
  }
});

router.get('/', (req, res) => {
  const resumePath = resolveResumePath();
  try {
    const content = fs.readFileSync(resumePath, 'utf-8');
    res.json({ content });
  } catch (err) {
    res.status(404).json({ error: 'Resume file not found', path: resumePath });
  }
});

router.put('/', (req, res) => {
  const { content } = req.body || {};
  if (typeof content !== 'string' || content.trim() === '') {
    return res.status(400).json({ error: 'Resume content must be a non-empty string' });
  }

  const resumePath = resolveResumePath();
  try {
    let backup = null;
    if (fs.existsSync(resumePath)) {
      const backupDir = path.join(path.dirname(resumePath), 'resume-backups');
      fs.mkdirSync(backupDir, { recursive: true });
      backup = `resume-${timestamp()}.md`;
      fs.copyFileSync(resumePath, path.join(backupDir, backup));
    }
    fs.writeFileSync(resumePath, content, 'utf-8');
    res.json({ ok: true, backup });
  } catch (err) {
    res.status(500).json({ error: `Failed to save resume: ${err.message}` });
  }
});

module.exports = router;
