# 資訊科技 7 年級第二學期 課程網站（115 學年度）

對應課程計畫第 15–29 週：電腦基本構造與資料處理 → 演算法與流程圖 → Scratch 循序與重複結構。
架構與第一學期（it-g7-115-1）、城市科技網站相同。

## 本機預覽（互動版）

```
pip install flask
python app.py
```
瀏覽器開 http://localhost:5000

## 修改內容

| 要改什麼 | 檔案 |
|---|---|
| 各章投影片與隨堂測驗 | `content/ch01.py` ～ `content/ch10.py` |
| 共用版型（卡片、流程圖、Scratch 積木樣式） | `content/_kit.py` |
| 首頁章節卡片、開放章數（`PUBLISHED`） | `templates/home.html` |
| 評量規準 | `templates/rubric.html` |
| 補充影片 | `content/enhancements.py` |

改完先跑 `python validate_site.py .`，顯示「通過 ✅」再匯出。

## 發布給學生（GitHub Pages）

1. `python make_static.py` → 產生 `docs/`（資料已內嵌，直接雙擊 `docs/index.html` 也能離線看）
2. 第一次上架：GitHub 新增 repo（例如 `it-g7-115-2`，Public），在此資料夾執行
   ```
   git init
   git add .
   git commit -m "資訊科技 7 年級第二學期課程網站"
   git branch -M main
   git remote add origin https://github.com/fhehshs/it-g7-115-2.git
   git push -u origin main
   ```
3. GitHub → repo → Settings → Pages → Source 選 **Deploy from a branch**，Branch 選 `main`、資料夾 **/docs** → Save
4. 學生網址：`https://fhehshs.github.io/it-g7-115-2/`

之後更新：改內容 → `python make_static.py` → `git add . && git commit -m "更新" && git push`。

## 注意
- 第 5 章 Dream PC 試算表的價格是**教學示範數字**，不是實際報價；學生要自己查價並記錄日期與來源。
- 影片使用「YouTube 搜尋按鈕」而非固定影片，避免影片下架失效；要嵌入指定影片，把該頁的 `'video'` 改成 `{'type': 'youtube', 'id': '影片ID', 'title': '…'}`（該頁 html 要有 `video_slot(頁碼)`，可參考 ch01 第 9 頁）。
- 隨堂測驗的登入與記分見下方「隨堂測驗登入記分」；沒設定時，成績只顯示在學生的畫面上，不會回傳。

## 隨堂測驗登入記分

學生用「學號＋自己設的 4 位數密碼」登入（10 章共用一次登入），按「送出答案」就把分數存到老師的 Google 試算表。沒登入也能看教材、做練習，只是不記分。

**運作方式**：答案和解析只放在後台（Apps Script），網頁上的測驗資料不帶答案；學生送出後，由後台批改並回傳對錯與解析。可以重複作答，試算表記「第一次分數」「最高分數」「作答次數」。

### 第一次設定（老師自己做）

1. 在這個資料夾執行 `python make_answers.py`，產生 `backend/quiz_answers.gs`（含答案，已列在 .gitignore，不會上傳）
2. 開一份新的 Google 試算表 →「擴充功能」→「Apps Script」
3. 刪掉原本內容，貼上 `backend/quiz_backend.gs` 全部內容；左邊「檔案」旁的 ＋ →「指令碼」，命名 `quiz_answers`，貼上 `backend/quiz_answers.gs` 全部內容；存檔
4. 上方選 `setup` → 執行（第一次會要求授權）→ 試算表會多出「名冊」「成績總表」「作答明細」
5. 把三班的 **班級、座號、姓名、學號** 四欄貼到「名冊」A2 開始的位置（跟九年級一樣的順序）
6. Apps Script 右上角「部署」→「新增部署作業」→ 類型「網頁應用程式」，執行身分「我」、誰可以存取「任何人」→ 部署
7. 把結尾是 `/exec` 的網址貼到 `content/config.py` 的 `QUIZ_API_URL`，執行 `python make_static.py`，再 commit／push

`QUIZ_API_URL` 留空時，網站照舊在網頁上批改，不會壞掉。

### 試算表裡有什麼

| 分頁 | 內容 |
|---|---|
| 名冊 | 班級、座號、姓名、學號；密碼欄是雜湊值（清空＝重設） |
| 成績總表 | 每人每份測驗一列（含姓名）：第一次分數、最高分數、作答次數、最後作答時間（送出時自動更新） |
| 作答明細 | 每次送出一列：得分、第幾次、每題對錯（例：1✔ 2✘選B） |
| 每人每章 | 選單「📝 隨堂測驗 → 更新每人每章」才更新：每章最高分加總、完成測驗數 |
| 各題答錯統計 | 選單「更新各題答錯統計」才更新：每題第一次答錯人數與比例 |

忘記密碼：在「名冊」選取學生的列 → 選單「🔑 選取的學生：重設密碼」。密碼連續錯 5 次會鎖 10 分鐘。

姓名之後才貼上或改過：選單「🪪 依名冊更新姓名」，會依學號把「成績總表」「作答明細」的姓名補成一致。姓名只存在試算表，不會傳到網頁。

### 之後修改題目

改 `content/chXX.py` → `python make_answers.py` → 把新的 `quiz_answers.gs` 貼回 Apps Script →「部署」→「管理部署作業」→ 編輯 → 版本選「新版本」→ 再 `python make_static.py` 並 push。

### 注意

- 這個 repo 是公開的，`content/chXX.py` 裡本來就有答案，GitHub 的修改紀錄也查得到舊答案。分數適合當平時成績的一小部分。
- 姓名、學號、名冊、`backend/quiz_answers.gs` 都不要放進 repo 或 `docs/`；試算表不要分享給學生。
- 登入只存在瀏覽器分頁（sessionStorage）。電腦教室共用電腦，下課前請學生按右上角「登出」。

