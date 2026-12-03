const express = require('express');
const router = express.Router();
const { Document, Packer, Paragraph, TextRun, BorderStyle } = require('docx');

const DEFAULT_ACCENT = '1E3A5F';

// Split a line into runs, turning **bold** spans into bold TextRuns.
function runsFromInline(text, opts = {}) {
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g).filter(s => s !== '');
  if (parts.length === 0) parts.push('');
  return parts.map(p => {
    const m = p.match(/^\*\*([^*]+)\*\*$/);
    return new TextRun({
      text: m ? m[1] : p,
      bold: opts.bold || !!m,
      color: opts.color,
      size: opts.size,
      allCaps: opts.allCaps
    });
  });
}

// Convert our Markdown subset (# / ## / ### / - / --- / **bold**) into docx paragraphs.
function markdownToParagraphs(md, accent) {
  const paras = [];
  for (const raw of String(md || '').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (/^#\s+/.test(line)) {
      paras.push(new Paragraph({
        children: runsFromInline(line.replace(/^#\s+/, ''), { bold: true, color: accent, size: 32 }),
        spacing: { after: 60 }
      }));
    } else if (/^##\s+/.test(line)) {
      paras.push(new Paragraph({
        children: runsFromInline(line.replace(/^##\s+/, ''), { bold: true, color: accent, size: 19, allCaps: true }),
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: accent, space: 1 } },
        spacing: { before: 160, after: 60 }
      }));
    } else if (/^###\s+/.test(line)) {
      paras.push(new Paragraph({
        children: runsFromInline(line.replace(/^###\s+/, ''), { bold: true, size: 21 }),
        spacing: { before: 120, after: 40 }
      }));
    } else if (/^[-*•]\s+/.test(line)) {
      paras.push(new Paragraph({
        children: runsFromInline(line.replace(/^[-*•]\s+/, ''), { size: 20 }),
        bullet: { level: 0 },
        spacing: { after: 20 }
      }));
    } else if (/^---+$/.test(line)) {
      paras.push(new Paragraph({
        border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CCCCCC', space: 1 } },
        spacing: { before: 80, after: 80 }
      }));
    } else if (line.trim() !== '') {
      paras.push(new Paragraph({
        children: runsFromInline(line, { size: 20 }),
        spacing: { after: 40 }
      }));
    }
  }
  return paras;
}

router.post('/', async (req, res) => {
  const { markdown, filename, accent } = req.body;
  if (!markdown) return res.status(400).json({ error: 'markdown is required' });

  const cleaned = String(accent || '').replace('#', '');
  const accentHex = /^[0-9a-fA-F]{6}$/.test(cleaned) ? cleaned.toUpperCase() : DEFAULT_ACCENT;

  try {
    const doc = new Document({
      styles: { default: { document: { run: { font: 'Calibri', size: 20 } } } },
      sections: [{
        properties: { page: { margin: { top: 720, bottom: 720, left: 720, right: 720 } } },
        children: markdownToParagraphs(markdown, accentHex)
      }]
    });
    const buffer = await Packer.toBuffer(doc);

    // Header filename is ASCII-safe; the browser sets the real (possibly non-ASCII) name via the download attribute.
    const asciiName = (String(filename || 'document').replace(/[^\x20-\x7e]+/g, '').replace(/[^\w-]+/g, '_').replace(/^_|_$/g, '')) || 'document';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${asciiName}.docx"`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: 'DOCX 產生失敗' });
  }
});

module.exports = router;
