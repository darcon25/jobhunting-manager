# Jobhunting Manager

> A local job-hunting assistant: paste a job post, get a JD gap analysis, a tailored resume and a cover letter draft, then export to PDF.
> Runs on your own computer; bring your own API key (Claude, OpenAI or OpenRouter).
> UI is in Traditional Chinese.

在自己電腦上跑的求職小幫手：貼上職缺 → AI 比對你的母版履歷 → 產出缺口報告、客製履歷和 Cover Letter → 修改後匯出 PDF。

![主畫面](docs/screenshot.png)

## 為什麼需要這個工具

**一份履歷打天下的時代已經過去了。**

現在一個職缺動輒上百人投遞，第一關常常是 AI／ATS 系統自動篩選，接著 HR 只花幾秒掃過，最後才輪到用人主管細看。同一份履歷投十家公司，很可能十家都在第一關就被刷掉——不是你不夠格，而是履歷沒有用對方的語言，說出對方最在意的事。

所以每一份工作都應該依照它的職缺內容（JD）微調履歷：

- **說對方在意的事**：先找出這家公司最看重的 5 件事，把最能證明這些能力的經歷放在最前面
- **用對方的用詞**：讓 AI／ATS 篩選、HR、用人主管三關都看得到關鍵字
- **只講真的事**：所有內容都來自你自己的母版履歷，AI 不會幫你編造經歷

但手動為每個職缺改一份履歷太花時間，這個工具把它縮短到幾分鐘：貼上職缺網址，AI 幫你比對、改寫，你只要做最後的修改。

**投得多，更要管得清楚。**

同時投十幾家公司，很容易忘記哪家投了、哪家沒消息。應徵看板讓你一眼看清楚：

- 哪些還**沒投遞**
- 哪些**正在進行中**，已經投了幾天
- 哪些**超過兩週沒回音**——自動移到「拒絕」，不用一直掛心
- 哪些**拿到 offer** 🎉

把心力放在值得追的機會上。

## 功能

- **應徵看板**：「尚未投遞 / 審核中 / 拒絕 / 錄取」四欄，拖拉移動；記錄投遞日與回覆日，投遞滿 14 天沒回覆自動移到「拒絕」
- **貼網址自動填入**：貼 LinkedIn 職缺網址按「讀取」，自動填公司、職位、職缺內容（104 不開放自動讀取，請手動貼上）
- **AI 分析**：公司最看重的 5 件事（附職缺原文出處）、你的履歷符合／欠缺哪些項目
- **客製履歷 + Cover Letter**：只用你母版履歷裡有的事實改寫，不會幫你編經歷；可以直接在畫面上修改
- **中英一鍵切換**：履歷與 Cover Letter 一起轉中文或英文
- **匯出**：PDF（匯出前自動檢查拼字文法）、Word
- **母版履歷健檢**：拿某個職缺比對你的母版履歷，找出最弱的段落和該補的資料
- **📐 分析規則**：AI 寫履歷要遵守的 4 條規則（篇幅、事實、重點、篩選），可以依自己經歷調整
- **簽名檔**：給獵頭的自我介紹＋連結，一鍵複製
- **新手小精靈**：第一次打開會一步一步帶你設定完成並跑完第一份履歷

## 需要準備

1. **Node.js 20 以上**：到 <https://nodejs.org> 下載 LTS 版安裝
2. **一組 AI 服務的 API Key**（三選一，見下方說明）
3. **你的履歷**，整理成 Markdown 格式（可以參考 [`data/resume.example.md`](data/resume.example.md)）

## 安裝

### 方式 A：交給 AI 幫你裝（推薦）

用 Claude Code 或 Codex 打開這個資料夾，跟它說：

> 請照 AGENTS.md 幫我安裝並啟動

它會檢查環境、安裝套件、啟動程式並告訴你網址。**API Key 不用給 AI**，等網頁打開後你自己貼在畫面上。

### 方式 B：手動

```bash
npm install
npm start
```

打開瀏覽器到 <http://localhost:3000>，照畫面上的小精靈做：

1. 設定 AI 服務 → 2. 貼上母版履歷 → 3. 認識分析規則 → 4. 貼職缺網址 → 5. 開始分析 → 6. 修改 → 7. 匯出 PDF → 8. 用看板追蹤應徵

## AI 服務與 API Key

API Key 就像一把鑰匙，讓這個工具用你的帳號呼叫 AI，費用由服務商依用量直接向你收取。
**注意：ChatGPT Plus、Claude Pro 這類月費訂閱不能用**，要另外申請 API Key 並儲值。

| 服務商 | 申請 Key | 適合誰 |
|---|---|---|
| Claude（Anthropic） | <https://console.anthropic.com/settings/keys> | 想要穩定的寫作品質 |
| OpenAI | <https://platform.openai.com/api-keys> | 已經有 OpenAI 帳號 |
| OpenRouter | <https://openrouter.ai/keys> | 一個 Key 用很多家模型，方便比較 |

設定位置：網頁左側欄「⚙ AI 設定」。按「測試連線並儲存」，連線成功才會存。

### 模型怎麼選

分析一份職缺會呼叫 AI 約 5 次，模型越強越貴。建議先用「平衡」等級，覺得品質不夠再換。

| 等級 | Claude | OpenAI | OpenRouter 範例 |
|---|---|---|---|
| 便宜快速 | `claude-haiku-5-5` | `gpt-5-mini` | — |
| 平衡（建議） | `claude-sonnet-5-5` | — | `anthropic/claude-sonnet-5.5` |
| 最高品質 | `claude-opus-5-5` | `gpt-5` | `anthropic/claude-opus-5.5`、`openai/gpt-5` |

OpenRouter 上還有 Gemini 等其他家模型，到 <https://openrouter.ai/models> 找到名稱後用「自行輸入模型名稱」貼上。模型名稱會隨服務商更新而改變；下拉選單找不到時，選「自行輸入模型名稱」貼上服務商官網上的名稱即可。實際價格以各服務商官網為準。

### 選配：公司研究自動搜尋

「自動搜尋」公司文化與新聞的按鈕使用 [Tavily](https://tavily.com)。要用的話，複製 `.env.example` 成 `.env`，填入 `TAVILY_API_KEY`，重新啟動。不設定也不影響其他功能。

## 資料存在哪

全部只存在你自己電腦的 `data/` 資料夾，不會上傳到任何地方（除了分析時把內容送給你選的 AI 服務商）。這些檔案都已排除在 git 之外。

| 檔案 | 內容 |
|---|---|
| `data/config.json` | AI 服務商、API Key、模型、小精靈進度 |
| `data/resume.md` | 你的母版履歷 |
| `data/rules.md` | 你的分析規則（第一次使用時從 `rules.example.md` 複製） |
| `data/signature.md` | 簽名檔 |
| `data/applications/*.json` | 每一筆應徵 |
| `data/*-backups/` | 母版履歷、分析規則存檔前的自動備份 |

## 常見問題

- **網頁打不開**：確認終端機裡 `npm start` 還在跑，網址是 <http://localhost:3000>
- **顯示「API Key 無效」或「餘額不足」**：到服務商網站確認 Key 和儲值，再到「⚙ AI 設定」重新貼上
- **想重看新手導覽**：左側欄最下方「？ 重看導覽」

## 注意事項

- AI 產出的履歷與 Cover Letter 是草稿，送出前請自己逐句核對
- LinkedIn 讀取功能只讀公開職缺頁面，僅供個人使用，請勿大量抓取

## 開發

```bash
npm test                        # 自動測試
bash scripts/privacy-check.sh   # 檢查有沒有個人資料混進程式碼（字串清單放 scripts/privacy-patterns.local）
```

## 授權

[MIT](LICENSE)
