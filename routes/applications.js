const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');

function getDataDir() {
  return process.env.APPLICATIONS_DIR ||
    path.join(__dirname, '../data/applications');
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function getFilePath(dir, id) {
  return path.join(dir, `${id}.json`);
}

const STATUSES = ['todo', 'active', 'offer', 'rejected'];
const STALE_DAYS = 14;

function daysSince(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const now = new Date();
  return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y, m - 1, d)) / 86400000);
}

// 投遞滿兩週沒回覆就當作沒機會。手動拖回審核中的（stale_exempt）不再自動移走。
function rejectIfStale(data, filePath) {
  if (data.status !== 'active' || !data.applied_at || data.replied_at || data.stale_exempt) return data;
  if (daysSince(data.applied_at) < STALE_DAYS) return data;
  const updated = { ...data, status: 'rejected', auto_rejected: true };
  fs.writeFileSync(filePath, JSON.stringify(updated, null, 2));
  return updated;
}

router.get('/', (req, res) => {
  const dir = getDataDir();
  ensureDir(dir);
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
  const apps = files.map(f => {
    const filePath = path.join(dir, f);
    const data = rejectIfStale(JSON.parse(fs.readFileSync(filePath, 'utf-8')), filePath);
    return {
      id: data.id,
      company: data.company,
      position: data.position,
      updated_at: data.updated_at,
      status: STATUSES.includes(data.status) ? data.status : 'todo',
      applied_at: data.applied_at || '',
      replied_at: data.replied_at || '',
      auto_rejected: Boolean(data.auto_rejected),
      // 健檢要拿某一筆的 JD 比對母版，面板裡得先知道哪幾筆有 JD 可選。
      // 列表不回傳 JD 全文（17 筆就是 17 份長文），只回一個布林值。
      has_jd: Boolean(data.jd && data.jd.trim())
    };
  }).sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
  res.json(apps);
});

router.get('/:id', (req, res) => {
  const dir = getDataDir();
  const filePath = getFilePath(dir, req.params.id);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
  res.json(JSON.parse(fs.readFileSync(filePath, 'utf-8')));
});

router.post('/', (req, res) => {
  const dir = getDataDir();
  ensureDir(dir);
  const { company = 'New Company', position = 'Position' } = req.body;
  const date = new Date().toISOString().split('T')[0];
  const slug = `${company}-${position}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  let id = `${date}-${slug}`;
  let counter = 1;
  while (fs.existsSync(getFilePath(dir, id))) {
    id = `${date}-${slug}-${counter}`;
    counter++;
  }
  const now = new Date().toISOString();
  const app = {
    id, company, position,
    company_website: '',
    status: 'todo',
    applied_at: '',
    replied_at: '',
    created_at: now, updated_at: now,
    jd: '',
    company_research: { culture: '', vision: '', news: '', manual_supplement: '' },
    resume_snapshot: '',
    analysis: null
  };
  fs.writeFileSync(getFilePath(dir, id), JSON.stringify(app, null, 2));
  res.status(201).json(app);
});

router.put('/:id', (req, res) => {
  const dir = getDataDir();
  const filePath = getFilePath(dir, req.params.id);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
  if (req.body.status !== undefined && !STATUSES.includes(req.body.status)) {
    return res.status(400).json({ error: `status must be one of: ${STATUSES.join(', ')}` });
  }
  const existing = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  const updated = { ...existing, ...req.body, id: existing.id, created_at: existing.created_at, updated_at: new Date().toISOString() };
  if (existing.auto_rejected && req.body.status && req.body.status !== 'rejected') {
    updated.auto_rejected = false;
    if (req.body.status === 'active') updated.stale_exempt = true;
  }
  fs.writeFileSync(filePath, JSON.stringify(updated, null, 2));
  res.json(updated);
});

router.delete('/:id', (req, res) => {
  const dir = getDataDir();
  const filePath = getFilePath(dir, req.params.id);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
  fs.unlinkSync(filePath);
  res.json({ success: true });
});

module.exports = router;
