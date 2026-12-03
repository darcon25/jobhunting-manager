const express = require('express');
const router = express.Router();
const axios = require('axios');

async function tavilySearch(query) {
  const response = await axios.post('https://api.tavily.com/search', {
    api_key: process.env.TAVILY_API_KEY,
    query,
    search_depth: 'basic',
    max_results: 3,
    include_answer: true
  });
  const data = response.data;
  return data.answer || (data.results || []).map(r => r.content).join('\n\n') || '';
}

router.post('/', async (req, res) => {
  const { company } = req.body;
  if (!company) return res.status(400).json({ error: 'company is required' });

  try {
    const [culture, vision, news] = await Promise.all([
      tavilySearch(`${company} company culture values mission`),
      tavilySearch(`${company} product roadmap vision 2025 2026`),
      tavilySearch(`${company} latest news hiring 2026`)
    ]);
    res.json({ culture, vision, news });
  } catch (err) {
    const status = err.response?.status;
    let error = 'Tavily 搜尋失敗';
    if (!process.env.TAVILY_API_KEY) error = 'TAVILY_API_KEY 未設定，請在 .env 填入 API Key';
    else if (status === 401 || status === 403) error = 'Tavily API Key 無效，請確認 .env 裡的 TAVILY_API_KEY';
    else if (status === 429) error = 'Tavily 請求次數超過限制，請稍後再試';
    else if (err.code === 'ENOTFOUND' || err.code === 'ECONNREFUSED') error = '無法連線到 Tavily，請確認網路連線';
    res.status(500).json({ error });
  }
});

module.exports = router;
