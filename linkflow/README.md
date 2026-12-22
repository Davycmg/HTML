# 連結流程 Linkflow

保存連結與 tag，並在同一個 tag 裡把連結排成有順序的流程（workflow）。網頁、Android App（`davycmg/APK` 的 `linkflow` 模組）、Chrome 擴充功能（`davycmg/Chrome-Extension` 的 `linkflow/`）共用這裡的程式，**改完請把 `core.js`、`app.js`、`save.js`、`style.css`、`index.html`、`save.html` 複製到另外兩邊**。

> 這是公開 repo：個人連結、備份檔、同步金鑰都不要放進來。

## 同步設定（一次性）
沒設定也能用，只是三邊各存各的。資料會存在你自己的 Google 試算表「連結流程資料」。
1. 到 https://script.google.com 新增專案，貼上 `Code.gs` 全部內容並儲存。
2. 選 `setup` 按「執行」，同意授權，在執行紀錄複製金鑰。
3. 「部署」→「新增部署作業」→「網頁應用程式」：執行身分「我」、存取權「任何人」→ 複製 `/exec` 網址。
4. 在網頁、App、擴充功能按「未設定同步」，填入網址與金鑰。第二台起可用「複製設定」的內容直接貼在網址欄。

有網址和金鑰的人就能讀寫你的連結，請勿外流。要換金鑰：在 Apps Script「專案設定」刪除指令碼屬性 `KEY`，再執行一次 `setup`。

同一筆資料在兩台都改過時，以較晚修改的為準。

## 打包成單一 HTML
`python3 build.py 輸出.html 備份.json`（備份檔由「選單 → 匯出備份檔」取得）
