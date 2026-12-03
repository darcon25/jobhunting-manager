const PDF_PLACEHOLDERS = ['新公司', '新職位', 'New Company', 'Position'];

function pdfFileTitle(resumeMd, company, position) {
  const nameLine = String(resumeMd || '').split('\n').find(l => l.startsWith('# '));
  const clean = (v) => {
    const s = String(v ?? '').trim();
    return s && !PDF_PLACEHOLDERS.includes(s) ? s : '';
  };
  const parts = [nameLine ? nameLine.slice(2).trim() : '', clean(company), clean(position)].filter(Boolean);
  return parts.length ? `${parts.join(' - ')} Resume` : 'Resume';
}

if (typeof module !== 'undefined') module.exports = { pdfFileTitle };
