require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(__dirname, 'data/applications');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 請求記錄：2026-09-16 查「履歷還是 3 頁」時，分不出使用者到底打了哪個端點、
// 有沒有成功，只能靠存檔內容反推。記下來就不用再猜。
app.use('/api', (req, res, next) => {
  const started = Date.now();
  const stamp = new Date().toTimeString().slice(0, 8);
  res.on('finish', () => {
    console.log(`[${stamp}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  });
  res.on('close', () => {
    if (!res.writableEnded) {
      console.log(`[${stamp}] ${req.method} ${req.originalUrl} -> 用戶端中斷 (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    }
  });
  next();
});

app.use('/api/resume', require('./routes/resume'));
app.use('/api/applications', require('./routes/applications'));
app.use('/api/company-research', require('./routes/research'));
app.use('/api/analyze', require('./routes/analyze'));
app.use('/api/health', require('./routes/health'));
app.use('/api/localize', require('./routes/localize'));
app.use('/api/brand', require('./routes/brand'));
app.use('/api/docx', require('./routes/docx'));
app.use('/api/signature', require('./routes/signature'));
app.use('/api/proofread', require('./routes/proofread'));
app.use('/api/job-link', require('./routes/job-link'));
app.use('/api/rules', require('./routes/rules'));
app.use('/api/settings', require('./routes/settings'));

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, '127.0.0.1', () => console.log(`Jobhunting Manager running at http://localhost:${PORT}`));
}

module.exports = app;
