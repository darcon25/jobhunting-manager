const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');

function resolveSignaturePath() {
  return process.env.SIGNATURE_PATH || path.join(__dirname, '../data/signature.md');
}

router.get('/', (req, res) => {
  try {
    res.json({ content: fs.readFileSync(resolveSignaturePath(), 'utf-8') });
  } catch (err) {
    // 第一次使用還沒有簽名檔：給範本讓使用者照著改
    let example = '';
    try {
      example = fs.readFileSync(path.join(__dirname, '../data/signature.example.md'), 'utf-8');
    } catch { /* 範本不見也不影響使用 */ }
    res.json({ content: example });
  }
});

router.put('/', (req, res) => {
  const { content } = req.body || {};
  if (typeof content !== 'string' || content.trim() === '') {
    return res.status(400).json({ error: 'Signature content must be a non-empty string' });
  }

  try {
    fs.writeFileSync(resolveSignaturePath(), content, 'utf-8');
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: `Failed to save signature: ${err.message}` });
  }
});

module.exports = router;
