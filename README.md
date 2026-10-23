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
| `get_component` | Trả schema đầy đủ của 1 block, chỉ gọi khi cần |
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

- `Section`, `Ticket`, `Part`: khung chứa, có thể lồng nhau.
- `Prose`, `Callout`, `Cards`, `Table`, `Code`, `List`, `Gallery`, `Questions`: nội dung.

Khai báo `toc` trên page và trên Section/Ticket thì kit tự sinh mục lục bên trái. Text hỗ trợ `` `code` ``, `**đậm**`, `[link](#anchor)`. Ví dụ đầy đủ: [`tasks/F00297.json`](tasks/F00297.json), dựng lại từ một artifact báo cáo bug. Spec khung tương ứng: [`templates/bug-report.json`](templates/bug-report.json).

## Skills (bài học tương tác)

Các bộ bài học dạng `ml-viz` / `test-viz` (React + Remotion, build ra một file HTML) được gom vào `/skills/`:

- `/skills/`: trang tổng, liệt kê mọi skill kèm số nhóm, số bài và nút bắt đầu.
- `/skills/<skill>/`: lộ trình của skill (nhóm → bài, mục tiêu từng nhóm, bài cần học trước).
- `/skills/<skill>/<bài>/`: app mở đúng bài trong khung, kèm bài trước / sau và link "Mở riêng". Sidebar bên trái liệt kê skill → nhóm → bài, mỗi cấp đóng / mở được (`<details>`, không cần JS); skill và nhóm đang xem tự mở.

Mỗi skill gồm hai thứ, đều commit:

| File | Nội dung |
|---|---|
| `skills/<skill>.json` | manifest: tiêu đề, mô tả, nhóm → bài (`id`, `title`, `deps`, `ready`). Validate bằng `src/catalog/skill.ts` lúc build, `npm run check` và test |
| `public/skills/<skill>/app.html` | app một file; bài được mở bằng `app.html?embed#/<id bài>` (`embed` ẩn link menu của chính app) |

Thêm hoặc cập nhật một skill từ project có cùng khuôn (`src/app/curriculum.ts`, `src/lessons/registry.ts`, `npm run build` → `out/<tên package>.html`):

```bash
node scripts/import-skill.ts ../test-viz --id testing --title "Test Viz: …" --summary "…" --build
```

Script đọc curriculum (thứ tự, nhóm, bài cần học trước), đánh dấu bài chưa làm (`lesson = null` trong registry) là "Sắp có", copy file build vào `public/skills/<skill>/app.html` rồi ghi manifest. Import lại thì giữ tiêu đề / mô tả cũ nếu không truyền mới. Video mp4 của Remotion không copy vào đây (vài chục MB mỗi skill), vẫn nằm ở `out/videos/` của project gốc.

## Kiến trúc

Xem bảng layer trong [CLAUDE.md](CLAUDE.md). Bảng này được kiểm tra tự động bởi `scripts/check-boundaries.ts`.

```
src/
  tokens/    CSS variables
  lib/       helper thuần
  catalog/   Zod schema + validate + chữ ký rút gọn   ← hợp đồng với Claude
  ui/        primitive stateless (Button, Card, Field, Badge, Value, Text, ToneText)
  stores/    nanostores: source (rows/filter/selection), page state
  blocks/    container: Grid, Section, Ticket, Part · nội dung: Prose, Callout, Cards, Table, Code, List, Gallery, Questions
             · data: StatCards, FilterBar, DataTable, DetailPanel, Form
  renderer/  spec → component (BlockNode), StateBar, loader lúc build
  layouts/ pages/   header (eyebrow, meta), mục lục bên trái
tasks/       spec từng task + mock/  (tasks/_import/ = outline tạm, không commit)
public/tasks/<id>/   ảnh của từng task
templates/   spec khung theo loại trang
skills/      manifest từng skill (bài học tương tác); app ở public/skills/<skill>/app.html
mcp/         MCP server, JSON Patch, truy cập file, inspect/import HTML, đọc project bài học
scripts/     check-boundaries, validate-tasks (cả skills), import-html, import-skill
.claude/skills/rebuild-page/   playbook cho agent khi dựng lại trang có sẵn
middleware.js                  cổng mật khẩu khi deploy Vercel
api/rows.js                    Vercel Function lưu dòng vào Postgres
test/                          test cho middleware và API (Postgres nhúng PGlite)
vercel.json                    cấu hình build/deploy
```

Muốn thêm block: thêm schema vào `catalog/blocks.ts`, component vào `blocks/`, và 1 dòng vào `renderer/registry.ts`.
