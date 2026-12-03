const express = require('express');
const router = express.Router();
const axios = require('axios');

// LinkedIn 的 guest 頁面不用登入就能讀到職缺；104 會擋自動讀取（403），只能手動貼。
function linkedInJobId(url) {
  if (!/linkedin\.com/i.test(url)) return null;
  const m = url.match(/currentJobId=(\d+)/) || url.match(/\/jobs\/view\/(?:[^/?#]*-)?(\d+)/);
  return m ? m[1] : null;
}

function decodeEntities(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function htmlToText(html) {
  const text = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/(p|li|ul|ol|div|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(text)
    .split('\n').map(l => l.trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function pick(html, cls, closing = '<\\/') {
  const m = html.match(new RegExp(`<[^>]*class="[^"]*${cls}[^"]*"[^>]*>([\\s\\S]*?)${closing}`));
  return m ? m[1] : '';
}

function parseLinkedIn(html) {
  return {
    company: htmlToText(pick(html, 'topcard__org-name-link')),
    position: htmlToText(pick(html, 'topcard__title')),
    jd: htmlToText(pick(html, 'show-more-less-html__markup', '<\\/div>'))
  };
}

router.post('/', async (req, res) => {
  const url = String(req.body.url || '').trim();
  if (/104\.com\.tw/i.test(url)) {
    return res.status(400).json({ error: '104 不開放自動讀取，請手動貼上 JD' });
  }
  const id = linkedInJobId(url);
  if (!id) return res.status(400).json({ error: '目前只支援 LinkedIn 職缺連結，請手動貼上 JD' });

  try {
    const { data } = await axios.get(`https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${id}`, { timeout: 30000 });
    const job = parseLinkedIn(String(data));
    if (!job.jd) return res.status(502).json({ error: '讀不到 JD 內容，請手動貼上' });
    res.json({ ...job, source: 'linkedin' });
  } catch (err) {
    const status = err.response?.status;
    let error = '讀取 LinkedIn 失敗，請稍後再試或手動貼上';
    if (status === 404) error = '找不到這個職缺，可能已關閉';
    else if (status === 429) error = 'LinkedIn 暫時限制讀取次數，請稍後再試';
    else if (err.code === 'ECONNABORTED') error = '讀取逾時，請確認網路後再試';
    res.status(502).json({ error });
  }
});

module.exports = router;
