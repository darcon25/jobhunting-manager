const fs = require('fs');
const path = require('path');

const RULE_SECTIONS = [
  { key: 'length', heading: 'Length', zh: '篇幅：履歷寫多長、每段經歷寫幾點' },
  { key: 'facts', heading: 'Facts', zh: '事實：只能用母版履歷裡有的內容，不准編造' },
  { key: 'focus', heading: 'Focus', zh: '重點：依公司最看重的 5 件事排序、取捨內容' },
  { key: 'screening', heading: 'Screening', zh: '篩選：同時寫給 AI/ATS、HR、用人主管三種讀者' }
];

const EXAMPLE_PATH = path.join(__dirname, '../data/rules.example.md');

function rulesPath() {
  return process.env.RULES_PATH || path.join(__dirname, '../data/rules.md');
}

function exampleContent() {
  return fs.readFileSync(EXAMPLE_PATH, 'utf-8');
}

function parseRules(md) {
  const byHeading = Object.fromEntries(RULE_SECTIONS.map(s => [s.heading.toLowerCase(), s.key]));
  const result = {};
  let key = null;
  let lines = [];
  const flush = () => {
    const text = lines.join('\n').trim();
    if (key && text) result[key] = text;
  };
  for (const line of String(md || '').split('\n')) {
    const m = line.match(/^##\s+(.+?)\s*$/);
    if (m) {
      flush();
      key = byHeading[m[1].toLowerCase()] || null;
      lines = [];
    } else {
      lines.push(line);
    }
  }
  flush();
  return result;
}

function ensureRulesFile() {
  const p = rulesPath();
  if (!fs.existsSync(p)) {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, exampleContent(), 'utf-8');
  }
  return p;
}

function loadRules() {
  const custom = parseRules(fs.readFileSync(ensureRulesFile(), 'utf-8'));
  return { ...parseRules(exampleContent()), ...custom };
}

module.exports = { RULE_SECTIONS, rulesPath, exampleContent, parseRules, ensureRulesFile, loadRules };
