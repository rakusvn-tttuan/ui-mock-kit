# mock-kit

Mỗi task có một trang mock tĩnh, UI thống nhất. Claude **không viết code** cho từng trang. Nó chỉ viết một spec JSON ngắn (khoảng vài trăm token), ghép từ catalog component có sẵn, thông qua MCP.

```
tasks/TASK-001.json ──▶ catalog (Zod validate) ──▶ renderer ──▶ dist/tasks/TASK-001/index.html
        ▲
   Claude (MCP: create_page / patch_page / build)
```

Stack: Astro (build tĩnh) · Svelte 5 (component) · nanostores (state) · Zod (catalog) · MCP SDK.

## Chạy

Yêu cầu Node ≥ 22.18, để chạy trực tiếp file `.ts` mà không cần build.

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # dist/ — mở bằng bất kỳ static server nào
npm run check    # kiểm tra ranh giới layer + validate tất cả tasks
npm test
```

## Build ra gì

`npm run build` → `dist/` (không commit, mỗi lần build sinh lại):

```
dist/
  index.html                       trang chủ: menu các task + template, thông tin build
  login/index.html                 form đăng nhập (dùng trên Vercel)
  tasks/<id>/index.html            trang task (+ ảnh copy từ public/tasks/<id>/)
  templates/<name>/index.html      preview spec khung trong templates/
  skills/index.html                trang tổng các skill (bài học tương tác)
  skills/<skill>/index.html        lộ trình của một skill
  skills/<skill>/<bài>/index.html  một bài: app của skill mở đúng bài, sidebar skill → nhóm → bài
  skills/<skill>/app.html          app đã build (copy từ public/skills/<skill>/)
  _astro/*.js                      JS dùng chung, chỉ trang app mock tải
  placeholder.svg                  ảnh minh hoạ cho template
```

## Deploy lên Vercel (preview có mật khẩu)

1. Import repo vào Vercel. `vercel.json` đã cấu hình sẵn: framework "Other", lệnh build là `npm run check && npm run build`, thư mục output là `dist/`, bật `trailingSlash` và header `noindex`.
2. Vào **Settings → Environment Variables**, thêm `PREVIEW_PASSWORD` cho cả Production và Preview. Thiếu biến này thì mọi request trả về 500, tức là mặc định chặn. Nếu muốn lưu dữ liệu, thêm cả `DATABASE_URL` (xem mục bên dưới). Danh sách đầy đủ có trong `.env.example`.
3. Mỗi lần push, Vercel build và tạo một URL preview riêng. Nhánh chính sẽ là production.

Xác thực nằm ở `middleware.js` (Vercel Routing Middleware):

- Middleware chạy trước mọi file, kể cả ảnh và JS.
- Người dùng đăng nhập ở `/login/` → kit đặt cookie `HttpOnly`, ký bằng HMAC, hết hạn sau 7 ngày. Đăng xuất ở `/logout`.
- Đổi `PREVIEW_PASSWORD` thì mọi phiên đăng nhập cũ hết hiệu lực.
- Khi chạy local (`npm run dev`) thì không có lớp xác thực.

Lưu ý: nếu project trên Vercel đang bật **Deployment Protection → Vercel Authentication** cho preview, người xem phải đăng nhập Vercel trước rồi mới tới bước nhập mật khẩu này. Muốn chỉ dùng mật khẩu thì tắt tuỳ chọn đó. Tính năng Password Protection có sẵn của Vercel không cần dùng, vì nó tính phí theo project.

## Lưu dữ liệu thêm mới (Postgres)

Mặc định, dòng thêm qua `Form` chỉ nằm trong bộ nhớ trình duyệt, tải lại trang là mất. Muốn lưu lâu dài:

1. Khai báo source cần lưu trong spec: `"persist": ["customers"]` (xem `tasks/TASK-002.json`).
2. Vào Vercel → **Marketplace → Neon (Postgres)** → kết nối với project. Integration sẽ tự thêm `DATABASE_URL`. Nếu dùng Postgres khác thì tự đặt biến `DATABASE_URL`.
3. Push code. Lúc build, `npm run db:migrate` tự tạo bảng `mock_rows`. Lệnh này không làm gì nếu chưa có `DATABASE_URL`.

Luồng dữ liệu:

```
Form ──addRow──▶ stores/page.ts ──fetch──▶ /api/rows (api/rows.js, Vercel Function) ──▶ Postgres
                 (thêm ngay trên UI,          GET / POST / DELETE ?task=&source=
                  lưu lỗi thì rollback)        bảng mock_rows(task, source, data jsonb)
```

- Khi mở trang, các dòng đã lưu (mới nhất trước) được hiển thị phía trên dữ liệu mock trong spec.
- Thanh trạng thái hiện nơi đang lưu: **Lưu vào Postgres** hoặc **Lưu tạm (trình duyệt)**. Khi đang lưu vào Postgres sẽ có thêm nút **Xoá dữ liệu đã lưu**.
- Không có `DATABASE_URL`, API trả 503 và trang tự chuyển sang chế độ lưu tạm, không báo lỗi.
- `/api/*` cũng đi qua middleware mật khẩu, chưa đăng nhập thì trả 401.
- Mỗi dòng tối đa 4 KB, chỉ nhận object phẳng gồm chuỗi, số và boolean.

Thử trên máy, không cần Vercel hay Postgres thật:

```bash
npm run build && npm run serve   # http://localhost:8787, mật khẩu mặc định "dev"
```

`serve` chạy middleware và API giống trên Vercel, với một Postgres nhúng (PGlite, dữ liệu lưu ở `.pglite/`). Nếu đã đặt `DATABASE_URL` thì `serve` dùng Postgres đó thay cho PGlite.

> Production và Preview dùng chung một database nếu cùng một `DATABASE_URL`. Neon có tuỳ chọn tạo branch database riêng cho mỗi preview deployment.

## Dùng với Claude

Trong `.mcp.json` đã khai báo server `mock-kit`. Claude Code sẽ tự nhận server này khi mở thư mục. Nếu dùng client khác, cấu hình lệnh chạy là `node mcp/server.ts`.

| Tool | Mục đích |
|---|---|
| `list_catalog` | Liệt kê block, mỗi block 1 dòng (khoảng 700 token cho cả catalog) |
| `get_component` | Trả chữ ký + ví dụ chạy được của 1 block (`schema: true` mới kèm JSON schema đầy đủ), chỉ gọi khi cần |
| `get_template` | Trả spec khung cho loại trang đã có, ví dụ `bug-report` |
| `list_pages` / `get_page` | Xem danh sách task / spec hiện tại |
| `create_page` | Validate rồi lưu `tasks/<id>.json`. Lỗi trả dạng `body[1].cols: …` |
| `patch_page` | Sửa spec bằng JSON Patch, không phải gửi lại cả spec |
| `inspect_html` | Trả outline gọn của một trang HTML có sẵn (đã bỏ style/script/base64). Ví dụ: 2,4 MB → khoảng 36 KB |
| `import_assets` | Tách ảnh base64 trong trang HTML thành file ở `public/tasks/<id>/` |
| `build` | Build ra HTML tĩnh |

Ví dụ prompt:

- *"Tạo mock cho TASK-123: danh sách sản phẩm, lọc theo danh mục, click vào thì xem chi tiết."*
- *"Dựng lại trang báo cáo này bằng kit: `<link artifact hoặc file .html>`"* → Claude làm theo skill `.claude/skills/rebuild-page`.

## Spec

```json
{
  "title": "Danh sách đơn hàng",
  "data": { "orders": "orders.json" },
  "body": [
    { "c": "FilterBar", "source": "orders", "search": "Tìm…", "filters": [{ "field": "status", "label": "Trạng thái" }] },
    { "c": "DataTable", "source": "orders", "cols": [{ "key": "id", "label": "Mã" }, { "key": "total", "label": "Tổng", "format": "money" }] }
  ]
}
```

Các block có cùng `source` sẽ dùng chung state: lọc, chọn dòng, thêm mới. Ví dụ: FilterBar lọc thì DataTable và StatCards cập nhật theo, click một dòng thì DetailPanel hiện chi tiết, submit Form thì bảng có thêm dòng mới. Trang nào có `data` thì có thêm thanh **ready / loading / empty / error** để reviewer xem trước mọi trạng thái của UI.

### Trang tài liệu (báo cáo bug, review…)

Trang không có `data` sẽ được hiển thị như một tài liệu và build ra **HTML thuần, không có bundle JS** (không hydrate; tính năng phóng to ảnh dùng một đoạn script inline nhỏ trong layout). Ví dụ F00297: khoảng 79 KB HTML, 0 KB JS. Các block dành cho loại trang này:

- `Section`, `Ticket`, `Part`, `Card` (thẻ thu gọn được, chạy không cần JS): khung chứa, có thể lồng nhau.
- `Prose`, `Callout`, `Cards`, `Table`, `Code`, `List`, `Gallery`, `Questions`, `Facts` (nhãn → giá trị), `Checklist` (mục đã xong / chưa xong): nội dung.

Khai báo `toc` trên page và trên Section/Ticket thì kit tự sinh mục lục bên trái. Text hỗ trợ `` `code` ``, `**đậm**`, `[link](#anchor)`. Ví dụ đầy đủ: [`tasks/F00297.json`](tasks/F00297.json), dựng lại từ một artifact báo cáo bug. Spec khung tương ứng: [`templates/bug-report.json`](templates/bug-report.json). Report điều tra / sửa một mục của hanbai (Tài liệu liên quan → ① Điều tra → ② Sửa và kiểm tra → BB test → Q&A, như các artifact U00344 V-xxx): [`templates/hanbai-investigation.json`](templates/hanbai-investigation.json).

## Skills (bài học tương tác)

`/skills/` gom các bộ bài học theo lộ trình:

- `/skills/`: trang tổng, liệt kê mọi skill kèm số nhóm, số bài và nút bắt đầu.
- `/skills/<skill>/`: lộ trình của skill (nhóm → bài, mục tiêu từng nhóm, bài cần học trước).
- `/skills/<skill>/<bài>/`: một bài, kèm bài trước / sau. Sidebar bên trái liệt kê skill → nhóm → bài, mỗi cấp đóng / mở được (`<details>`, không cần JS); skill và nhóm đang xem tự mở.

| File | Nội dung |
|---|---|
| `skills/<skill>.json` | manifest: tiêu đề, mô tả, `gated` (khoá bài, xem dưới), nhóm → bài (`id`, `title`, `deps`, `ready`). Validate bằng `src/catalog/skill.ts` lúc build, `npm run check` và test |
| `skills/<skill>/<slug bài>.json` | **cách chính**: mỗi bài là một page spec giống task (slug `1.3` → `1-3`), dựng từ catalog. `npm run check` validate từng bài |
| `skills/<skill>/STORY.md` | tuỳ chọn, cho skill kể theo truyện: bảng nhân vật, nơi chốn, dòng thời gian. `npm run check` báo lỗi khi `Dialogue` có người nói không nằm trong bảng **Nhân vật** |
| `public/skills/<skill>/app.html` | cách cũ (ML Viz, Test Viz): app một file build sẵn, bài mở bằng `app.html?embed#/<id bài>` trong khung |

### Block cho bài học

| Block | Loại | Dùng để |
|---|---|---|
| `Steps` | tĩnh | các bước có đánh số, kèm code / output |
| `Terminal` | tĩnh | transcript dòng lệnh: `$ ` = lệnh, `! ` = lỗi |
| `Dialogue` | tĩnh | cảnh truyện: lời thoại của từng nhân vật (huy hiệu chữ cái đầu, màu theo nhân vật), dòng không có `who` là lời dẫn |
| `Quiz` | tương tác | câu hỏi trắc nghiệm, chấm ngay, có giải thích; `pass` = % đúng để qua bài (khảo hạch của skill `gated`) |
| `Bisect` | tương tác | tìm phần tử lỗi đầu tiên trong một dãy có thứ tự (git bisect, các bước xử lý) |
| `Reduce` | tương tác | delta debugging: rút gọn input / tập khác biệt về tập nhỏ nhất vẫn lỗi |
| `Shell` | tương tác | mini shell (`grep`, `cut`, `awk`, `sort`, `uniq`… nối bằng `\|`) trên file, có câu hỏi chấm điểm |
| `Threads` | tương tác | chạy từng bước các thread theo thứ tự tự chọn để lộ race condition / deadlock |
| `DebugTrace` | tương tác | debugger trên một lần chạy đã ghi: step, breakpoint, watch, call stack |
| `AlgoTrace` | tương tác | các trạng thái đã ghi của một thuật toán trên mảng / bảng 2D hoặc đồ thị / cây; `watch` = xem từng bước, `do` = người học tự bấm ô / nút thuật toán xử lý tiếp theo, có gợi ý khi sai |
| `LineChart` | tĩnh | biểu đồ đường SVG nhiều series, trục y tuyến tính hoặc log (tăng trưởng Big-O, số phép so sánh đếm được) |

Trang nào dùng block tương tác thì tự hydrate (kể cả khi không có `data`); còn lại vẫn là HTML tĩnh.

### Khoá bài (`"gated": true`)

Skill có `gated` thì bài chỉ mở khi mọi bài trong `deps` đã qua khảo hạch:

- Qua khảo hạch = làm hết một `Quiz` có `pass` trên trang bài và đúng từ `pass`% trở lên. Quiz phát sự kiện `quiz-pass`; layout skill ghi bài đó vào `localStorage` (`skills-progress`).
- Sidebar và trang tổng quan skill hiện 🔒 / ✓ cho từng bài; trang bài chưa mở chỉ hiện danh sách bài cần qua trước.
- Tiến độ nằm trong trình duyệt của người học (không theo tài khoản, xoá dữ liệu trình duyệt là mất), nên đây là khoá mềm.
- `npm run check` báo lỗi nếu một bài đã sẵn sàng của skill `gated` không có Quiz `pass` (bài sau sẽ không bao giờ mở được).

### Skill dạng app build sẵn (cách cũ)

Project cùng khuôn ml-viz / test-viz (`src/app/curriculum.ts`, `src/lessons/registry.ts`, `npm run build` → `out/<tên package>.html`) nhập bằng:

```bash
node scripts/import-skill.ts ../test-viz --id testing --title "Test Viz: …" --summary "…" --build
```

Script đọc curriculum, đánh dấu bài chưa làm là "Sắp có", copy file build vào `public/skills/<skill>/app.html` rồi ghi manifest. Skill mới nên viết bằng page spec thay vì cách này.

## Catalog playground (giống Storybook)

`/catalog/` liệt kê mọi block theo nhóm. Chọn một block, đổi tuỳ chọn bằng control sinh từ schema (checkbox, select, ô nhập, JSON cho giá trị lồng nhau) hoặc sửa thẳng JSON, kết quả hiện ngay. Spec sai thì báo lỗi theo đường dẫn giống MCP và giữ bản hợp lệ gần nhất. Nút "Chép spec" lấy đúng node để dán vào trang.

```bash
npm run dev      # http://localhost:4321/catalog/#Table
```

Ba cách dùng cùng một catalog:

| Ai | Cách |
|---|---|
| Người | `/catalog/` (xem, thử), `npm run kit -- catalog | block <Tên> | templates | new <id> [template] | check <file>` |
| Claude | MCP `list_catalog`, `get_component`, `create_page`, `patch_page` · skill `.claude/skills/build-page` |
| Agent / script khác | `/catalog.json` trên site đã build (chữ ký + ví dụ + template), hoặc lệnh `kit` |

Ví dụ của từng block nằm ở `src/catalog/examples.ts`, có test bắt buộc block nào cũng có ví dụ hợp lệ.

### Bảng có công cụ

`Table` (bảng tĩnh trong tài liệu) và `DataTable` (bảng theo `data`) nhận `tools`:

```json
{ "c": "Table", "tools": ["search", "sort", "filter", "columns"], "hide": ["File"],
  "cols": [{ "label": "ID", "mono": true }, "Mức khẩn", "Nhóm", "File"],
  "rows": [["V-008", { "t": "Khẩn cấp", "tone": "danger", "badge": true }, "Phân quyền", "ActionController.php"]] }
```

| Tool | Tác dụng |
|---|---|
| `search` | ô tìm trên mọi ô của dòng |
| `sort` | bấm tiêu đề cột: tăng → giảm → bỏ. Shift + bấm: thêm cột sắp xếp phụ (hiện ▲1 ▼2) |
| `filter` | nút phễu ở từng cột: chọn nhiều giá trị, lọc nhiều cột cùng lúc, ô trống hiện là "(trống)" |
| `columns` | chọn cột hiển thị; `hide` là các cột ẩn sẵn |

Trang chỉ hydrate (tải JS) khi có bảng dùng `tools`; bảng không có `tools` vẫn là HTML tĩnh. Logic nằm ở `src/lib/tablekit.ts` (có test), giao diện ở `src/ui/DataGrid.svelte`.

### Layout dạng tab

Trang dài nhiều phần (work request, tổng hợp điều tra) đặt `"layout": "tabs"` ở cấp trang. Mỗi `Section` cấp cao nhất (bắt buộc có `id`) thành một tab, nhãn lấy từ `toc` hoặc `title`. Thanh tab dính trên đầu, kèm:

- Mục lục của tab đang mở (các `Card` có `id`, 2 cấp)
- Mở hết / Đóng hết các `Card`
- Đổi giao diện: theo hệ thống → sáng → tối (nhớ trong trình duyệt)
- Nút lên đầu trang

Link `#id` tới mục nằm ở tab khác sẽ tự chuyển tab, mở các card bao quanh rồi cuộn tới. Không có JS thì mọi phần hiện nối tiếp nhau. Template mẫu: `templates/hanbai-workrequest.json` (xem ở `/templates/hanbai-workrequest/`).

## Kiến trúc

Xem bảng layer trong [CLAUDE.md](CLAUDE.md). Bảng này được kiểm tra tự động bởi `scripts/check-boundaries.ts`.

```
src/
  tokens/    CSS variables
  lib/       helper thuần
  catalog/   Zod schema + validate + chữ ký rút gọn   ← hợp đồng với Claude
  ui/        primitive stateless (Button, Card, Field, Badge, Value, Text, ToneText, DataGrid)
  stores/    nanostores: source (rows/filter/selection), page state
  blocks/    container: Grid, Section, Ticket, Part, Card · nội dung: Prose, Callout, Cards, Table, Code, List, Gallery, Questions, Facts, Checklist, Bars
             · data: StatCards, FilterBar, DataTable, DetailPanel, Form
  renderer/  spec → component (BlockNode), StateBar, loader lúc build, Playground + gallery (trang /catalog/)
  layouts/ pages/   header (eyebrow, meta), mục lục bên trái
tasks/       spec từng task + mock/  (tasks/_import/ = outline tạm, không commit)
public/tasks/<id>/   ảnh của từng task
templates/   spec khung theo loại trang
skills/      manifest từng skill (bài học tương tác); app ở public/skills/<skill>/app.html
mcp/         MCP server, JSON Patch, truy cập file, inspect/import HTML, đọc project bài học
scripts/     check-boundaries, validate-tasks (cả skills), import-html, import-skill, kit (catalog từ terminal)
.claude/skills/build-page/     playbook cho agent khi dựng trang mới từ spec
.claude/skills/rebuild-page/   playbook cho agent khi dựng lại trang có sẵn
middleware.js                  cổng mật khẩu khi deploy Vercel
api/rows.js                    Vercel Function lưu dòng vào Postgres
test/                          test cho middleware và API (Postgres nhúng PGlite)
vercel.json                    cấu hình build/deploy
```

Muốn thêm block: thêm schema vào `catalog/blocks.ts`, component vào `blocks/`, 1 dòng vào `renderer/registry.ts`, và ví dụ + nhóm vào `catalog/examples.ts`.
