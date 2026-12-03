const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const { RULE_SECTIONS, rulesPath, exampleContent, ensureRulesFile } = require('../lib/rules');

function timestamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-` +
    `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function backupAndWrite(content) {
  const target = rulesPath();
  let backup = null;
  if (fs.existsSync(target)) {
    const backupDir = path.join(path.dirname(target), 'rules-backups');
    fs.mkdirSync(backupDir, { recursive: true });
    backup = `rules-${timestamp()}.md`;
    fs.copyFileSync(target, path.join(backupDir, backup));
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf-8');
  return backup;
}

router.get('/', (req, res) => {
  try {
    res.json({ content: fs.readFileSync(ensureRulesFile(), 'utf-8'), sections: RULE_SECTIONS });
  } catch (err) {
    res.status(500).json({ error: `讀取分析規則失敗：${err.message}` });
  }
});

router.put('/', (req, res) => {
  const { content } = req.body || {};
  if (typeof content !== 'string' || content.trim() === '') {
    return res.status(400).json({ error: '分析規則不能是空的' });
  }
  try {
    res.json({ ok: true, backup: backupAndWrite(content) });
  } catch (err) {
    res.status(500).json({ error: `儲存分析規則失敗：${err.message}` });
  }
});

router.post('/reset', (req, res) => {
  try {
    const content = exampleContent();
    const backup = backupAndWrite(content);
    res.json({ content, backup });
  } catch (err) {
    res.status(500).json({ error: `還原預設失敗：${err.message}` });
  }
});

module.exports = router;
