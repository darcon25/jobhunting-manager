const express = require('express');
const router = express.Router();
const axios = require('axios');

const DEFAULT_ACCENT = '#1e3a5f';

function normalizeHex(h) {
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return '#' + h.toLowerCase();
}

function toRgb(hex) {
  const h = hex.replace('#', '');
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}

function toHex({ r, g, b }) {
  const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}

function relLuminance({ r, g, b }) {
  const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastWhite(rgb) {
  return 1.05 / (relLuminance(rgb) + 0.05);
}

function isGrayish({ r, g, b }) {
  return (Math.max(r, g, b) - Math.min(r, g, b)) < 24;
}

function darkenToReadable(hex) {
  const base = toRgb(hex);
  let scale = 1;
  let rgb = base;
  while (contrastWhite(rgb) < 4.5 && scale > 0.05) {
    scale -= 0.05;
    rgb = { r: base.r * scale, g: base.g * scale, b: base.b * scale };
  }
  return toHex(rgb);
}

function extractBrandColor(html) {
  // 1. CSS variable named primary/accent/brand
  const varMatch = html.match(/--[a-z0-9-]*(?:primary|accent|brand)[a-z0-9-]*\s*:\s*(#[0-9a-fA-F]{3,6})/i);
  if (varMatch) { const n = normalizeHex(varMatch[1]); if (n) return n; }
  // 2. most frequent non-gray hex
  const hexes = html.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || [];
  const counts = {};
  for (const raw of hexes) {
    const n = normalizeHex(raw);
    if (!n || isGrayish(toRgb(n))) continue;
    counts[n] = (counts[n] || 0) + 1;
  }
  const sorted = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  if (sorted.length) return sorted[0];
  // 3. theme-color meta
  const meta = html.match(/<meta[^>]+name=["']theme-color["'][^>]+content=["'](#[0-9a-fA-F]{3,6})["']/i);
  if (meta) { const n = normalizeHex(meta[1]); if (n && !isGrayish(toRgb(n))) return n; }
  return null;
}

router.post('/', async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'url is required' });
  try {
    const resp = await axios.get(url, {
      timeout: 8000,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JobhuntingManager/1.0)' }
    });
    const source = extractBrandColor(String(resp.data));
    const accent = source ? darkenToReadable(source) : DEFAULT_ACCENT;
    res.json({ accent, source });
  } catch (err) {
    res.json({ accent: DEFAULT_ACCENT, source: null, warning: '無法擷取官網配色，使用預設色' });
  }
});

module.exports = router;
