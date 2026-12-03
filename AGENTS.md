# AGENTS.md — 給 AI 工具的安裝與開發說明

這是 Jobhunting Manager：Node.js + Express 的本機求職小幫手，前端是純 HTML/CSS/JS。

## 幫使用者安裝並啟動

使用者多半不是工程師，請用白話說明每一步在做什麼。

1. 執行 `node -v`，確認版本 ≥ 20。沒有安裝或版本太舊：請使用者到 https://nodejs.org 下載 LTS 版安裝後再回來。**不要**替使用者用 sudo、改系統設定或安裝其他版本管理工具。
2. 在專案根目錄執行 `npm install`。
3. 在背景執行 `npm start`，看到 `Jobhunting Manager running at http://localhost:3000` 代表成功。port 3000 被占用時改用 `PORT=3001 npm start`（Windows PowerShell：`$env:PORT=3001; npm start`）。
4. 幫使用者打開瀏覽器：macOS `open http://localhost:3000`、Windows `start http://localhost:3000`、Linux `xdg-open http://localhost:3000`。打不開就把網址給使用者自己點。
5. 告訴使用者：「接下來照網頁上的小精靈做：設定 AI 服務 → 貼母版履歷 → 認識分析規則 → 貼職缺網址 → 分析。」

**不要要求使用者把 API Key 貼在對話裡。** Key 一律由使用者在網頁「⚙ AI 設定」自己貼，存在本機 `data/config.json`。

## 開發

- 測試：`npm test`（jest）。新功能先寫測試。
- 改了 `routes/*.js`、`lib/*.js`、`server.js` 要重啟 server 才會生效；改 `public/*` 重新整理瀏覽器即可。
- 提交前執行 `bash scripts/privacy-check.sh`，確保沒有個人資料混進程式碼（要檢查的字串寫在 `scripts/privacy-patterns.local`，一行一個；這個檔案不會被 commit）。
- `data/` 下的使用者檔案（`config.json`、`resume.md`、`rules.md`、`signature.md`、`applications/*.json`、備份）都在 `.gitignore`，不要 commit。

## 架構

- `lib/config.js`：AI 設定讀寫（`data/config.json`，沒有時退回 `.env` 的 `ANTHROPIC_API_KEY`），API Key 對外只回遮罩
- `lib/llm.js`：統一的 AI 呼叫 `complete({ prompt, maxTokens, effort?, override? })`，支援 `anthropic`、`openai`、`openrouter`；錯誤轉成 `LlmError`，`errorMessage()` 產生中文提示
- `lib/rules.js`：分析規則（`data/rules.md`，四段 `## Length / Facts / Focus / Screening`，缺段時用 `data/rules.example.md` 補）
- `routes/`：每個 API 一個檔案（analyze、health、localize、proofread 會呼叫 AI）
- `public/`：`app.js` 主程式；`ai-settings.js`、`onboarding.js`、`tour.js`、`pdf-title.js` 為獨立模組
