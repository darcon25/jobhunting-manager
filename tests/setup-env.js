const os = require('os');
const path = require('path');

// 測試絕不能讀到使用者真的 data/config.json（裡面有真 API Key，會真的打 API 花錢）
process.env.CONFIG_PATH = path.join(os.tmpdir(), `jm-test-none-${process.pid}`, 'config.json');
process.env.RULES_PATH = path.join(os.tmpdir(), `jm-test-rules-${process.pid}`, 'rules.md');
