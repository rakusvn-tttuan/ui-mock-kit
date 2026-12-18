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
pnpm install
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

1. Import repo vào Vercel. `vercel.json` đã cấu hình sẵn: framework "Other", lệnh build là `npm run check && npm run db:migrate && npm run build`, thư mục output là `dist/`, bật `trailingSlash` và header `noindex`.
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
- Backend trả lỗi có nội dung (4xx / 5xx kèm JSON `{ "error": "…" }`, trừ 501 / 503) nghĩa là **từ chối** dòng đó: dòng không được thêm, câu `error` hiện trong toast và ngay trong Form / hộp thoại (giữ nguyên giá trị đã nhập). Không có backend (lỗi mạng, 404 trang tĩnh, 501, 503) thì vẫn lưu tạm như cũ.
- `/api/*` cũng đi qua middleware mật khẩu, chưa đăng nhập thì trả 401.
- Mỗi dòng tối đa 4 KB, chỉ nhận object phẳng gồm chuỗi, số và boolean.

Thử trên máy, không cần Vercel hay Postgres thật:

```bash
npm run build && npm run serve   # http://localhost:8787, mật khẩu mặc định "dev"
```

`serve` chạy middleware và API giống trên Vercel, với một Postgres nhúng (PGlite, dữ liệu lưu ở `.pglite/`). Nếu đã đặt `DATABASE_URL` thì `serve` dùng Postgres đó thay cho PGlite.

> Production và Preview dùng chung một database nếu cùng một `DATABASE_URL`. Neon có tuỳ chọn tạo branch database riêng cho mỗi preview deployment.

### Trang lưu trong Neon: agent sửa qua API, production tự build lại

Mặc định production build trang từ `tasks/*.json` trong git (`PAGE_STORE=file`). Muốn agent sửa trang qua API và
production cập nhật theo, hãy cho cả API lẫn Vercel dùng chung một database Neon:

```
agent ──HTTP──▶ API (Docker / npm run api) ──▶ Neon: trang, version, ảnh (mk_*)
                       │ POST /api/deploy                    ▲
                       └──▶ Vercel deploy hook ──▶ build: db:migrate (ghi ảnh ra public/tasks/) → astro build
```

1. Neon đã nối với project (mục trên) → có `DATABASE_URL`.
2. Vercel → **Settings → Environment Variables**: thêm `PAGE_STORE=postgres` (Production; thêm cả Preview nếu preview
   cũng đọc từ database).
3. Vercel → **Settings → Git → Deploy Hooks**: tạo hook cho nhánh `main`, chép URL.
4. Máy chạy API (Docker hoặc `npm run api`): `PAGE_STORE=postgres`, `DATABASE_URL=<URL Neon>`,
   `MOCKKIT_DEPLOY_HOOK=<URL hook>`, `MOCKKIT_API_TOKEN=…`. Với Docker: `DOCKER_DATABASE_URL=<URL Neon>`.
   Mạng chặn cổng 5432 (proxy công ty): thêm `PG_TRANSPORT=websocket` để nói chuyện với Neon qua WebSocket cổng 443
   (`@neondatabase/serverless`). Proxy kiểm tra TLS thì đặt `NODE_EXTRA_CA_CERTS`; compose đưa CA đó vào container
   cả lúc chạy. Site trong container khi đó giữ rows của `/api/rows` trong PGlite.
5. Redeploy một lần. Database trống thì lần build đầu tự nhập `tasks/*.json` và ảnh trong `public/tasks/`
   (`MOCKKIT_SEED=0` để bỏ). Từ đó Neon là nguồn của trang; sửa `tasks/*.json` trong git không còn tác dụng
   với production (nhập lại bằng `npm run page -- import`).

Agent sửa xong gọi `POST /api/deploy`; khoảng 1–2 phút sau production có trang mới. Ảnh upload qua API được lưu trong
database (`mk_page_assets`), nên chú ý dung lượng gói Neon (gói free 0.5 GB).

## Dùng với Claude

Trong `.mcp.json` đã khai báo server `mock-kit`. Claude Code sẽ tự nhận server này khi mở thư mục. Nếu dùng client khác, cấu hình lệnh chạy là `node mcp/server.ts`.

| Tool | Mục đích |
|---|---|
| `list_catalog` | Liệt kê block, mỗi block 1 dòng (khoảng 700 token cho cả catalog) |
| `get_component` | Trả schema đầy đủ của 1 block, chỉ gọi khi cần |
| `get_template` | Trả spec khung cho loại trang đã có, ví dụ `bug-report` |
| `list_pages` / `get_page` | Xem danh sách task / spec hiện tại (kèm version) |
| `create_page` | Validate rồi lưu vào page store (file / SQLite / Postgres). Lỗi trả dạng `body[1].cols: …` |
| `patch_page` | Sửa spec bằng JSON Patch, không phải gửi lại cả spec. Truyền `version` để khoá lạc quan |
| `delete_page` | Xoá trang khỏi page store |
| `page_history` | Lịch sử version (SQLite/Postgres), `revert` để khôi phục |
| `layout_settings` | Xem / đặt / reset layout mặc định cho mọi trang artifact |
| `inspect_html` | Trả outline gọn của một trang HTML có sẵn (đã bỏ style/script/base64). Ví dụ: 2,4 MB → khoảng 36 KB |
| `import_assets` | Tách ảnh base64 trong trang HTML thành file ở `public/tasks/<id>/` |
| `build` | Build ra HTML tĩnh. Có `id` thì chỉ build trang đó vào `out/<id>/` (nhanh, không đụng `dist/`) |

Ví dụ prompt:

- *"Tạo mock cho TASK-123: danh sách sản phẩm, lọc theo danh mục, click vào thì xem chi tiết."*
- *"Dựng lại trang báo cáo này bằng kit: `<link artifact hoặc file .html>`"* → Claude làm theo skill `.claude/skills/rebuild-page`.

## Trang artifact: lưu trong database, build lại bằng lệnh

Mục tiêu: mọi HTML artifact (báo cáo kiểu U00344) sinh ra từ **một spec + một khung chung**, lưu trong database
và agent sửa được qua MCP hoặc HTTP API rồi build lại.

### ① Khung artifact (`layout`)

Spec có key `layout` thì dùng khung artifact (theo quy ước skill artifact-layout): header gọn, thanh nav dính trên
đầu chứa tab + công cụ (Mục lục, Mở hết / Đóng hết, đổi giao diện sáng/tối, nút lên đầu trang). Không có `layout`
thì vẫn là trang cũ có mục lục bên trái.

```json
{ "title": "…", "layout": { "main": "tabs", "cardsOpen": "first" }, "body": [ { "c": "Section", "id": "tong-quan", "toc": "Tổng quan", "title": "…", "children": [ { "c": "Card", … } ] } ] }
```

| Key | Mặc định | Ý nghĩa |
|---|---|---|
| `main` | `tabs` | `tabs`: mỗi Section cấp cao nhất (bắt buộc có `id`) là một tab; `grid`: block xếp lưới; `single`: một cột |
| `gridMinCol` | `360` | Độ rộng tối thiểu một cột lưới (px) |
| `cardsOpen` | `first` | Card không ghi `open`: `first` (card đầu mỗi tab mở), `all`, `none` |
| `dense` | `false` | Card không ghi `dense` dùng padding gọn (`Card.dense` riêng từng card thắng) |
| `toc` / `tocDepth` | `true` / `2` | Popover "Mục lục" của tab hiện tại |
| `expandAll`, `theme`, `scrollTop` | `true` | Các nút trên nav |
| `labels` | `false` | Nút trên nav hiện chữ cạnh icon; mặc định chỉ icon (chữ nằm ở tooltip / aria-label) |
| `scrollTopAt` | `480` | Cuộn quá bao nhiêu px thì hiện nút lên đầu trang |
| `header` | `true` | `false`: bỏ phần đầu trang (eyebrow, tiêu đề, summary, meta), nav nằm trên cùng; tiêu đề vẫn ở tab trình duyệt |
| `stateBar` | `true` | `false`: ẩn thanh xem trước trạng thái (ready / loading / empty / error, nơi lưu dòng thêm) trên trang dữ liệu — dùng cho dashboard thật |
| `width` | `normal` | Độ rộng nội dung: `normal` 1120px, `wide` 1440px, `full` hết cửa sổ |

Thứ tự ưu tiên: mặc định của kit < setting `layout` lưu trong store (`layout_settings`, `npm run page -- layout`) < `page.layout`.
Section có `open` (`true` mở / `false` đóng) thành khối gập được (theo nút Mở hết / Đóng hết); Section là tab thì không gập được.
Link `#id` mở đúng tab và mở các Card cha. Không có JS thì mọi tab hiện lần lượt, nav thành mục lục thường.

Icon và màu cho tab / Section: `"icon"` = icon phẳng hai lớp (SVG inline, không tải gì thêm) đứng trước tên tab, trước
tiêu đề Section ở mọi bố cục và trước mục của Section trong Mục lục; `"color"` = màu của icon, của gạch dưới tab đang mở
và nền nhạt khi rê chuột lên tab. Tab không có `color` giữ nguyên kiểu cũ (icon theo màu chữ). Icon chỉ để trang trí
(`aria-hidden`), tên tab vẫn là chữ.

```json
{ "c": "Section", "id": "memory", "title": "Bộ nhớ", "icon": "brain", "color": "violet", "children": [ … ] }
```

| Prop | Giá trị |
|---|---|
| `icon` | `brain` `robot` `tasks` `share` `chart` `book` `activity` `history` `home` `settings` `database` `users` `bell` `search` `code` `file` `calendar` `shield` `cloud` `bolt` `folder` `star` `flag` `link` `chat` `key` `globe` `layers` `list` `server` `eye` `tag`; tên đồng nghĩa: `memory` = brain, `agent` = robot, `checklist` = tasks, `analytics` = chart, `reference` = book, `log` = activity |
| `color` | `blue` `green` `amber` `violet` `teal` `rose` `slate` `orange` `indigo` `cyan` `pink` `red` (token `--c-pal-<tên>`, có giá trị riêng cho nền sáng và tối) hoặc mã hex `#rgb` / `#rrggbb` (dùng nguyên cho cả hai nền) |
Spec khung: [`templates/artifact-report.json`](templates/artifact-report.json); [`templates/hanbai-investigation.json`](templates/hanbai-investigation.json) cũng đã dùng khung này.

### ② Page store: file, SQLite hoặc Postgres (cấu hình qua `.env`)

Mỗi trang lưu tách 3 phần: `settings` (layout), `spec` (meta + body), `data` (rows của từng source), cộng bảng lịch sử
50 version gần nhất và bảng setting chung. Agent vẫn đọc / ghi nguyên một spec, nên JSON Patch path không đổi.

```bash
# .env (ở gốc repo; biến môi trường có sẵn được ưu tiên hơn)
PAGE_STORE=sqlite              # file (mặc định: tasks/*.json) | sqlite | postgres
SQLITE_FILE=data/mock-kit.db   # khi PAGE_STORE=sqlite (data/ đã có trong .gitignore)
DATABASE_URL=postgres://user:pass@host:5432/db   # khi PAGE_STORE=postgres (dùng chung với /api/rows)
MOCKKIT_API_TOKEN=…            # bắt buộc nếu mở API ra ngoài localhost
MOCKKIT_API_PORT=8790
MOCKKIT_API_HOST=127.0.0.1
```

SQLite dùng `node:sqlite` có sẵn trong Node (không thêm dependency); Postgres dùng driver `postgres` sẵn có.
Bảng: `mk_pages`, `mk_page_data`, `mk_page_versions`, `mk_page_assets`, `mk_settings`, và cho skill `mk_skills`,
`mk_skill_lessons`, `mk_skill_files` (tạo tự động; `npm run db:migrate` cũng tạo). Skill (manifest + từng bài + `STORY.md`
+ app build sẵn) nằm cùng store với trang: build, `npm run check` và API đều đọc từ đó.
Với SQLite/Postgres, data dạng `"orders.json"` được nhúng thẳng vào database khi lưu, nên build không cần file mock.

```bash
npm run page -- import              # tasks/*.json → store (chuyển từ file sang SQLite/Postgres)
npm run page -- list | get <id> | put <id> <spec.json> | patch <id> <ops.json> | rm <id>
npm run page -- history <id>        # revert <id> <version> để khôi phục
npm run page -- export [--dir tasks]  # store → file JSON (review, commit)
npm run page -- layout '{"main":"grid"}'   # layout mặc định; "reset" để xoá
npm run page -- skills | skill-get <id> | skill-import [ids] | skill-export [ids] [--dir <root>] | skill-rm <id>
npm run page -- dump --out mock-kit.sql   # mọi trang + ảnh + skill → file SQL cho Postgres (psql -f)
npm run page -- build <id>          # chỉ trang đó → out/<id>/tasks/<id>/index.html
npm run build                       # cả site → dist/, đọc trang từ store đang cấu hình
```

Chuyển trang và skill sang Postgres (file SQL hoặc import thẳng, từng bước): [`docs/postgres-import.md`](docs/postgres-import.md).

Trang tài liệu (không hydrate) build một mình ra thư mục tự đủ: HTML đã nhúng CSS, ảnh nằm cạnh, có thể publish
thẳng thành một artifact.

### ③ HTTP API cho agent

`npm run api` → `http://127.0.0.1:8790`. Gửi `Authorization: Bearer $MOCKKIT_API_TOKEN` khi đã đặt token (không có token
thì server chỉ nghe localhost).

| Method | Path | Body | Kết quả |
|---|---|---|---|
| GET | `/api` hoặc `/api/guide` | | hướng dẫn cho agent (Markdown, không cần token) |
| GET | `/api/catalog` | | chữ ký block (text) |
| GET | `/api/pages` | | `[{ id, title, version, updatedAt }]` |
| GET | `/api/pages/:id` | | `{ id, version, spec }` |
| PUT | `/api/pages/:id` | `{ spec, version, unhide?, note? }` | tạo / thay (201 / 200, 422 lỗi spec, 428 thiếu version với trang đã có, 409 lệch version hoặc làm lộ block ẩn) |
| PATCH | `/api/pages/:id` | `{ ops, version, unhide?, note? }` | JSON Patch (version bắt buộc; op trên `…/hidden` = chủ động ẩn / hiện) |
| DELETE | `/api/pages/:id` | | `{ deleted }` |
| GET | `/api/pages/:id/history` | | `{ versions }` |
| POST | `/api/pages/:id/revert` | `{ version }` | lưu lại version cũ thành version mới |
| POST | `/api/pages/:id/build` | | `{ files, standalone, build }` — bản build được lưu (HTML + spec + version) |
| GET | `/api/pages/:id/builds` | | `[{ build, specVersion, hash, size, createdAt, note }]` mới nhất trước |
| GET | `/api/pages/:id/builds/:n[/spec]` | | HTML của build n / `{ …, spec }` spec đã dùng |
| POST | `/api/pages/:id/builds/:n/restore` | | lưu spec của build n thành version mới |
| GET | `/api/pages/:id/versions/:v` | | `{ version, spec }` (store SQL giữ 50 bản) |
| GET | `/api/pages/:id/html` | | HTML để publish: bản build mới nhất, 409 nếu trang đã đổi sau lần build |
| GET | `/api/pages/:id/assets` | | `[{ file, size }]` ảnh của trang (lưu cùng store) |
| PUT | `/api/pages/:id/assets/:file` | bytes ảnh (png/jpg/gif/webp/svg, ≤ 16 MiB) | `{ file, size }` (201) |
| GET | `/api/templates[/:name]` | | tên các template / spec mẫu |
| PUT | `/api/templates/:name` | `{ spec }` | lưu template (`templates/<name>.json`, validate) |
| GET | `/api/skills[/:id]` | | danh sách skill / `{ id, version, skill: { manifest, lessons, story? } }` |
| PUT / DELETE | `/api/skills/:id` | `{ skill, version? }` | tạo / thay cả skill (validate như `npm run check`) |
| GET / PUT | `/api/skills/:id/lessons/:slug` | `{ spec, version? }` | đọc / thay một bài (409 lệch version) |
| POST | `/api/build` | | build cả site vào `dist/` |
| POST | `/api/build/home` | | build riêng trang chủ → `out/_home/index.html`, thay vào `dist/index.html` nếu site đã build |
| POST | `/api/deploy` | | gọi deploy hook Vercel (`MOCKKIT_DEPLOY_HOOK`) → `{ job }` (202; 501 nếu chưa cấu hình) |
| GET / PUT | `/api/settings/layout` | `{ layout | null }` | layout mặc định |
| POST | `/mcp` | JSON-RPC | các tool MCP qua Streamable HTTP (stateless) — Claude Code / agent ở máy khác |
| GET | `/api/setup`, `/api/setup.sh` | | cách nối Claude Code tới **server này** (Markdown) / script cài plugin (không cần token) |

Xem trước trang vừa build (chỉ localhost): `http://127.0.0.1:8790/preview/<id>/`; bản build đã lưu: `/preview/<id>/builds/<n>/`.
Mỗi lần build **một** trang (API, MCP `build(id)`, `npm run page -- build <id>`) được lưu vào page store (bảng
`mk_page_builds`; store file: `data/builds/<id>/`), HTML trùng lần trước thì không lưu thêm. CLI: `npm run page -- builds <id>`,
`build-get <id> <n> [--spec] [--out f]`, `build-restore <id> <n>`. HTML build ra nhúng spec đã publish + id + version
(`<script type="application/json" id="mk-spec">`) để page builder mở lại.

**Ẩn / hiện khi publish**: block nào cũng nhận `"hidden": true` — vẫn nằm trong spec (builder hiện mờ), nhưng không có
trong trang build / publish (Section ẩn thì ẩn cả bên trong). `MOCKKIT_SHOW_HIDDEN=1` khi build để thấy cả block ẩn.
Trình duyệt gọi được API chỉ từ các origin trong `MOCKKIT_API_CORS` (mặc định `http://localhost:4321` và `:8787`, cho page builder).

### ④ Page builder (kéo thả)

`/builder/` (dev: `npm run dev` → http://localhost:4321/builder/) dựng trang / template / bài học từ các block có sẵn:

- **Trái**: bảng block theo nhóm (bố cục, nội dung, bài học, dữ liệu) — kéo vào canvas hoặc bấm để thêm sau block
  đang chọn (vào trong nếu là block chứa); tab **Cấu trúc** = cây block, kéo để đổi chỗ / lồng vào.
- **Giữa**: canvas vẽ bằng chính component của catalog; bấm để chọn, kéo để di chuyển (mép trên/dưới = trước/sau,
  giữa block chứa = vào trong). **Xem trước** = trang chạy thật (Quiz, Bisect… bấm được).
- **Phải**: form thuộc tính sinh từ schema của catalog (chuỗi, số, enum, danh sách mục, object lồng; tuple / bảng
  ô = JSON), tab JSON cho cả block, lỗi validate ngay tại block (viền đỏ). Không chọn gì = thông tin trang
  (title, summary, `layout`, `data`…).
- Block mới có sẵn nội dung mẫu hợp lệ (lấy từ cách dùng nhỏ nhất trong templates / tasks / skills); block dữ liệu tự
  thêm nguồn `data` mẫu.
- **Mở…**: template có sẵn (làm trang mới hoặc sửa template), trang trong page store, bài học của skill, JSON dán vào.
  **Lưu** (Ctrl+S) / **Lưu thành…**: trang (`PUT /api/pages`, khoá version), template (`templates/<tên>.json`), bài
  học (`PUT /api/skills/:id/lessons/:slug`). **Build & xem** build trang rồi mở `/preview/<id>/`. Luôn có **Chép /
  Tải JSON** để dùng với MCP / CLI.
- **Bảng**: chọn một `Table` → lưới sửa ngay tên cột và ô; thêm / chuyển / xoá hàng và cột, tone / badge / mono / gộp
  cột cho từng ô, dán từ Excel / Google Sheets (TSV), nút ⤢ mở lớn.
- **Ẩn khi publish**: công tắc ở đầu bảng thuộc tính, hoặc biểu tượng 👁 trong tab Cấu trúc. Block ẩn mờ đi trên canvas;
  **Xem trước** và bản build không có nó.
- **Lịch sử** (trang trong page store): các bản build (xem, mở spec để sửa, khôi phục) và các phiên bản spec.
  **Mở… → HTML đã build**: chọn file `index.html` đã build → mở lại đúng phiên bản trong page store (có cả block ẩn).
- Link thẳng: `/builder/#open=page:<id>`, `#open=template:<tên>`, `#open=lesson:<skill>/<slug>`, `#new` (trang chủ dùng).
- Ctrl+Z / Ctrl+Y, Delete, Ctrl+D (nhân bản), Esc. Bản nháp tự lưu trong trình duyệt.
- Kết nối: nút ⚙ (URL API, token). Chạy `npm run api`; nếu site chạy ở origin khác thì thêm vào `MOCKKIT_API_CORS`.

Hướng dẫn đầy đủ cho agent dựng trang qua API (quy trình, map block, lỗi hay gặp): [`docs/agent-guide.md`](docs/agent-guide.md).

### Chạy bằng Docker

Một container chạy cả API (8790, bắt buộc token) và site đã build (8787, mật khẩu `PREVIEW_PASSWORD`). Image giữ
source và `node_modules` để build lại trang ngay trong container (~775 MB).

```bash
export MOCKKIT_API_TOKEN=$(openssl rand -hex 24)
docker compose up --build -d                       # SQLite trên volume "data"
# Postgres: service postgres trong compose
PAGE_STORE=postgres DOCKER_DATABASE_URL=postgres://mockkit:mockkit@postgres:5432/mockkit \
  docker compose --profile postgres up --build -d
```

- Lần đầu với store SQL trống: import `tasks/*.json` (`MOCKKIT_SEED=0` để bỏ), rồi build lại site từ store
  (`MOCKKIT_BUILD_ON_START=0` để dùng `dist/` có sẵn trong image).
- Volume: `data` (SQLite), `assets` (`public/tasks/`, ảnh của trang), `pglite` (rows của `/api/rows`).
  Ảnh của trang mới: `PUT /api/pages/<id>/assets/<file>` (hoặc `docker cp`).
- Port chỉ mở trên `127.0.0.1`; đổi bằng `MOCKKIT_API_PORT` / `MOCKKIT_SITE_PORT`. Trong container API nghe `0.0.0.0`
  nên compose bắt buộc `MOCKKIT_API_TOKEN`; `/preview/` tắt, lấy HTML qua `GET /api/pages/:id/html`.
- Site `:8787` chuyển tiếp `/mcp` và `/api/*` (trừ `/api/rows`) sang API, nên chỉ cần đưa **một** hostname ra ngoài
  (tunnel / reverse proxy vào `:8787`); builder trên site gọi API qua chính origin đó.
- **Agent và Claude Code dùng container**: MCP ở `http://127.0.0.1:8790/mcp`, hướng dẫn kèm địa chỉ thật ở
  `/api/setup`, plugin Claude Code cài bằng `curl -fsSL http://127.0.0.1:8790/api/setup.sh | sh` —
  chi tiết: [`docs/container.md`](docs/container.md). Agent khác: [`AGENTS.md`](AGENTS.md).
- Mạng có proxy kiểm tra TLS: compose đưa CA trong `NODE_EXTRA_CA_CERTS` vào `pnpm install` dưới dạng build secret
  (`docker build --secret id=ca,src="$NODE_EXTRA_CA_CERTS" .` khi build tay).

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

Các block có cùng `source` sẽ dùng chung state: lọc, chọn dòng, thêm mới. Ví dụ: FilterBar lọc thì DataTable, DataChart và StatCards cập nhật theo, click một dòng thì DetailPanel hiện chi tiết, submit Form thì bảng có thêm dòng mới. Trang nào có `data` thì có thêm thanh **ready / loading / empty / error** để reviewer xem trước mọi trạng thái của UI.

`DataTable` có thêm vài prop tuỳ chọn (không đặt thì bảng y như cũ):

| Prop | Mặc định | Tác dụng |
|---|---|---|
| `sort` | `false` | bấm tiêu đề cột để sắp xếp (tăng → giảm → bỏ); Shift+bấm (hoặc Shift+Enter) / ô "+ cột phụ…" trên thanh sắp xếp thêm cột thứ 2, 3…; tiêu đề hiện chiều ▲▼ và thứ tự ưu tiên. So sánh số, ngày (ISO hoặc `format: "date"`), chữ (tiếng Việt, số trong chữ theo giá trị); ô trống luôn ở cuối |
| `sortBy` | – | thứ tự ban đầu `[{ "key", "dir": "asc" \| "desc" }]`, phần tử đầu là khoá chính (tự bật `sort`) |
| `columns` | `false` | nút **Cột n/m**: bật / tắt từng cột, "Hiện hết", "Mặc định" (luôn còn ít nhất một cột) |
| `hiddenCols` | – | key các cột ẩn lúc đầu (vẫn bật lại được trong nút Cột) |
| `remember` | – | khoá localStorage (`mock-kit:table:<remember>`): giữ thứ tự sắp xếp, cột đang hiện và độ rộng cột qua lần tải lại |
| `resizable` | `false` | kéo mép phải tiêu đề cột để đổi độ rộng (chuột, cảm ứng; hoặc focus tay nắm rồi ←/→, Shift = bước lớn, Delete = về mặc định); bấm đúp tay nắm: cột đó về độ rộng tự động; "Độ rộng mặc định" trong nút **Cột** (hoặc cạnh thanh sắp xếp khi không có nút Cột) bỏ hết. Chữ dài bị cắt `…` và hiện đủ khi rê chuột (tối đa 28em khi chưa đặt độ rộng, nên một cột "Tên" dài không còn đẩy bảng tràn ngang) |
| `wrap` | `false` | cùng `resizable`: chữ dài xuống dòng thay vì bị cắt |
| `pageSize` | – | số dòng mỗi trang (5..1000): chỉ vẽ một trang, thanh phân trang « ‹ Trang x / n · dòng a–b / N › » ở dưới. Lọc, tìm, sắp xếp vẫn chạy trên mọi dòng; đổi bộ lọc / từ khoá / sắp xếp thì về trang 1, dòng mới từ `refresh` thì giữ trang đang xem. Dùng cho log vài nghìn dòng: mỗi lần poll chỉ vẽ lại một trang |
| `refresh` | – | số giây (0..3600) giữa hai lần đọc lại `source` từ host (source phải nằm trong `persist`), như `Flow` |
| `actions` | – | nút **+ Thêm** và cột **Thao tác** mở hộp thoại Form / xác nhận, gửi một dòng tới `source` của hành động rồi đọc lại bảng (xem **Thao tác trên bảng** bên dưới) |

Sắp xếp chạy trên các dòng đã lọc (FilterBar), chọn dòng vẫn mở DetailPanel như cũ.

**Thao tác trên bảng (`actions`).** `DataTable.actions` thêm nút **+ Thêm** trên thanh công cụ (`create`) và một cột cuối **Thao tác** với nút cho từng dòng (`row`). Bấm nút mở hộp thoại (Esc, nút ×, bấm ra ngoài để đóng; ô đầu tiên được focus) chứa Form cùng kiểu trường như block `Form`; gửi = `addRow(action.source, giá trị)` (`POST /api/rows?source=…`), xong thì đóng, hiện toast và đọc lại source của bảng; backend từ chối thì câu lỗi hiện trong hộp thoại.

| Khoá | Tác dụng |
|---|---|
| `label`, `title?` | chữ trên nút; tiêu đề hộp thoại (mặc định = `label`); `{key}` = giá trị cột của dòng được bấm |
| `source` | source nhận dòng gửi đi (liệt kê trong `persist` để lên backend; không thì thêm vào bộ nhớ trình duyệt). Hành động trên dòng gửi vào chính source của bảng thì dòng được sửa tại chỗ (lưu tạm) |
| `submit?` | chữ nút gửi (mặc định = `label`) |
| `fields` | trường Form; với hành động trên dòng, trường được điền sẵn từ cột cùng tên của dòng, `value` có `{key}` được điền từ dòng (`"value": "{id}"` + `hidden`) |
| `confirm?`, `tone?: "danger"` | câu hỏi xác nhận (có `{key}`); không có `fields` thì hộp thoại chỉ xác nhận và gửi `{ id }` của dòng. Hộp thoại xác nhận focus nút **Huỷ** |
| `when?` | chỉ hiện nút trên dòng thoả: `{ key, equals?, notEquals?, empty?: boolean }` (mọi điều kiện cùng đúng; chỉ có `key` = cột đó khác rỗng) |

**Trường của Form** (block `Form` và `actions`): `type` thêm `multiselect` (chip có ô chọn, dùng Tab / Space; giá trị gửi đi là một chuỗi nối bằng `", "`, nên dòng vẫn phẳng; điền sẵn tách theo dấu phẩy hoặc nhận mảng). Khoá mới, đều tuỳ chọn: `optionsFrom: { source, key }` (lựa chọn = các giá trị khác rỗng của cột đó trong dòng hiện có, tách theo dấu phẩy, nối sau `options`), `allowCustom` (select / multiselect: gõ thêm giá trị ngoài danh sách), `value` (mặc định), `required` (select bắt buộc không có dòng trống "Tất cả"), `hint` (chữ nhỏ dưới ô), `readonly` (hiện nhưng không sửa, vẫn gửi), `hidden` (không hiện, vẫn gửi). Không dùng khoá mới thì Form và FilterBar như cũ.

```json
{ "c": "DataTable", "source": "tokens", "cols": [{ "key": "name", "label": "Tên" }, { "key": "status", "label": "Trạng thái", "format": "badge" }],
  "actions": {
    "create": { "label": "Thêm token", "source": "token_ops", "fields": [
      { "name": "op", "label": "op", "hidden": true, "value": "create" },
      { "name": "name", "label": "Tên", "required": true },
      { "name": "scopes", "label": "Quyền", "type": "multiselect", "options": ["memory:read", "memory:write"], "required": true } ] },
    "row": [
      { "label": "Thu hồi", "source": "token_ops", "tone": "danger", "confirm": "Thu hồi token {name}?", "when": { "key": "status", "equals": "active" },
        "fields": [{ "name": "op", "label": "op", "hidden": true, "value": "revoke" }, { "name": "id", "label": "id", "hidden": true, "value": "{id}" }] } ] } }
```

`format` của cột (`DataTable.cols`, `DetailPanel.fields`): `text` (mặc định; object hiện dạng JSON một dòng), `money`, `date`, `badge`, `code`: khối chữ đơn cách giữ nguyên khoảng trắng / thụt lề / xuống dòng, dòng dài tự xuống dòng, cao quá 20em thì cuộn (trong ô bảng: 8em). Object, hoặc chuỗi chứa JSON object / mảng, được in đẹp thụt 2 khoảng; chuỗi khác giữ nguyên. Dùng cho payload JSON của log trong DetailPanel; ở đó khối có thêm nút **Sao chép** (chép đúng chữ đang hiện, đổi thành "Đã chép" 1,5 giây).

**Dữ liệu sống (`refresh`).** `DataTable`, `DataChart`, `StatCards` (prop ở cấp block, áp cho mọi source mà các thẻ đếm) và `Flow` có `refresh`: số giây giữa hai lần đọc lại một source trong `persist` qua `GET /api/rows`. Các block cùng source dùng chung một timer (chu kỳ ngắn nhất) và cùng một danh sách dòng, nên bảng, biểu đồ và thẻ KPI luôn khớp nhau. Lần đọc bị bỏ qua khi tab đang ẩn, khi lần trước chưa xong, khi reviewer đang xem trạng thái khác; lỗi thì giữ dòng cũ; dòng y hệt lần trước thì không đặt lại. Dòng không đổi giữ nguyên object cũ (so JSON), nên poll chỉ thêm dòng mới lên đầu thì bảng chỉ chèn `<tr>` mới (hàng được key theo object), dòng đang chọn vẫn được chọn.

**Tham số đọc (`sourceParams`).** Cấp trang: `"sourceParams": { "activity": { "days": 7, "limit": 2000 } }` gửi thêm query vào mỗi lần đọc source đó: `GET /api/rows?task=…&source=activity&days=7&limit=2000` (string / number / boolean; chỉ cho source trong `persist`; không ghi đè `task` / `source`). Host tự quyết định hiểu tham số nào.

```json
{ "data": { "activity": [] }, "persist": ["activity"], "sourceParams": { "activity": { "days": 7, "limit": 2000 } },
  "body": [
    { "c": "StatCards", "refresh": 15, "items": [{ "label": "Sự kiện", "source": "activity" }] },
    { "c": "DataChart", "source": "activity", "kind": "column", "x": "hour", "series": [{ "field": "n", "label": "Sự kiện" }], "refresh": 15 },
    { "c": "DataTable", "source": "activity", "pageSize": 50, "sort": true, "refresh": 15,
      "cols": [{ "key": "at", "label": "Lúc" }, { "key": "kind", "label": "Loại" }, { "key": "summary", "label": "Nội dung" }] }] }
```

```json
{ "c": "DataTable", "source": "orders", "sort": true, "sortBy": [{ "key": "total", "dir": "desc" }], "columns": true,
  "hiddenCols": ["note"], "remember": "orders", "resizable": true,
  "cols": [{ "key": "id", "label": "Mã" }, { "key": "total", "label": "Tổng", "format": "money" }, { "key": "note", "label": "Ghi chú" }] }
```

`DataChart` vẽ biểu đồ sống từ một source: `bar` (xếp hạng ngang, mặc định top 10), `column` (cột theo x), `stack` (cột chồng: các phần của một tổng theo x), `line` (đường theo x), `scatter` (mỗi dòng một chấm tại (`x`, `series[0]`), cả hai trục là số). Trục giá trị luôn từ 0 và chỉ một trục; `unit: "pct"` cho giá trị phần trăm; `target` vẽ đường tham chiếu đứt nét có tên và số. Rê chuột / tab tới một cột hiện giá trị. Màu series theo thứ tự cố định (tối đa 6, đã kiểm mù màu cho nền sáng và tối); vài màu nền sáng dưới 3:1 nên đặt kèm một DataTable cùng source làm bảng số.

```json
{ "c": "DataChart", "source": "daily", "kind": "stack", "x": "day", "title": "Tiền token đi vào đâu mỗi ngày",
  "series": [{ "field": "w_output", "label": "Output" }, { "field": "w_cache_read", "label": "Đọc cache" }] }
```

`scatter` có thêm vài prop (chỉ dùng được với kind này): `xLabel` (tên trục x, mặc định là tên field), `size` (field số → diện tích bong bóng), `label` (field tên điểm: hiện trong tooltip, vẽ cạnh chấm khi ≤ 12 điểm), `color` (field phân loại → màu + chú giải; quá 6 giá trị thì 5 giá trị nhiều nhất + "khác"), `median: true` (đường trung vị đứt nét trên cả hai trục, chia bốn góc). Trục x / y không bắt buộc từ 0 (giữ 0 khi số nhỏ nhất dưới ¼ số lớn nhất); `unit`, `target` áp cho trục y. Mọi kind nhận `refresh` (xem "Dữ liệu sống" ở trên).

```json
{ "c": "DataChart", "source": "agents", "kind": "scatter", "title": "Dùng nhiều × hiệu quả", "x": "tokens", "xLabel": "Token / 30 ngày",
  "series": [{ "field": "eff", "label": "Hiệu quả (%)" }], "unit": "pct", "size": "sessions", "label": "agent", "color": "client", "median": true }
```

`Flow` vẽ sơ đồ nút / cạnh có chuyển động (giống React Flow / Svelte Flow, viết bằng SVG thuần): trạng thái agent nối với hub theo thời gian thực, hoặc sơ đồ kiến trúc tĩnh.

| Prop | Mặc định | Tác dụng |
|---|---|---|
| `nodes` | – | `{ id, label, sub?, kind?: agent\|hub\|store\|service\|client\|group, parent?, status?: online\|idle\|offline\|ok\|warn\|error, collapsed?, x?, y? }`. `parent` = id của nút nhóm, nút được vẽ bên trong và nhóm tự co giãn quanh các nút con. `collapsed: true` = nhóm bắt đầu ở dạng đóng (một hộp, nút con ẩn, cạnh của nút con gộp về hộp: cộng `activity`, nhãn "n đường · activity"); người xem bấm ▸ / ▾ trên nhóm hoặc ⊞ / ⊟ (mở / đóng mọi nhóm) — lựa chọn của người xem giữ nguyên qua các lần `refresh`. `x` / `y` = góc trên trái (px, tương đối với nhóm); không có thì tự xếp |
| `edges` | – | `{ id?, from, to, label?, animated?, status?, activity? }`. `animated`: nét đứt chạy theo chiều from → to; `activity` là bộ đếm, tăng giữa hai lần đọc thì cạnh loé lên một lần (một chấm chạy dọc cạnh) |
| `source` | – | source của trang, mỗi dòng `{ "type": "node" \| "edge", ...cùng các field }`, gộp lên trên `nodes` / `edges` tĩnh theo id (cạnh: `id` hoặc `from->to`); field khác của dòng hiện trong bảng chi tiết khi bấm nút |
| `refresh` | – | số giây giữa hai lần đọc lại `source` (source phải nằm trong `persist`): trạng thái đổi mà không cần tải lại trang. Page state đọc `GET /api/rows?task=…&source=…` (memory-hub trả dòng sống), một timer cho mỗi source, dừng khi tab bị ẩn |
| `layout` | `lr` | hướng tự xếp: `lr` trái → phải, `tb` trên → dưới (xếp theo tầng, giảm cạnh cắt nhau) |
| `height` | `420` | chiều cao khung (px); sơ đồ tự vừa khung |
| `legend` | `true` | chú giải: số nút theo trạng thái, cạnh "đang truyền" |
| `interactive` | `true` | kéo nền để di chuyển, Ctrl/⌘ + cuộn (hoặc chụm hai ngón, hoặc nút + − ⤢) để phóng to, kéo nút để dời (↺ xếp lại); bấm / Enter trên nút luôn mở bảng chi tiết, ←↑→↓ dời nút đang focus; nhóm có nút con mở / đóng được (▸ / ▾, Enter trên nút ▸) |

Màu theo token (sáng / tối): online / ok xanh (online có vòng sáng nhấp nháy), idle / warn vàng cam, offline xám (nét đứt, mờ), error đỏ. `prefers-reduced-motion` tắt mọi chuyển động. Trang có `Flow` luôn hydrate; SVG đã đầy đủ ngay trong HTML tĩnh.

```json
{ "data": { "live": [] }, "persist": ["live"],
  "body": [{ "c": "Flow", "title": "Agent kết nối hub", "source": "live", "refresh": 10,
    "nodes": [{ "id": "hub", "label": "memory-hub", "kind": "hub", "status": "ok" }, { "id": "db", "label": "SQLite", "kind": "store" }],
    "edges": [{ "from": "hub", "to": "db", "animated": true }] }] }
```

Dòng của `live` (ví dụ): `{ "type": "node", "id": "a1", "label": "claude-main", "kind": "agent", "status": "online", "parent": "m1", "last_seen": "14:58" }`, `{ "type": "edge", "from": "a1", "to": "hub", "animated": true, "activity": 42 }`.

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
| (page store) | với `PAGE_STORE=sqlite|postgres` các file dưới đây nằm trong bảng `mk_skills*`: `npm run page -- skill-import` để đưa vào, `skill-export` để lấy ra ([hướng dẫn](docs/postgres-import.md)) |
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

## Kiến trúc

Xem bảng layer trong [CLAUDE.md](CLAUDE.md). Bảng này được kiểm tra tự động bởi `scripts/check-boundaries.ts`.

```
src/
  tokens/    CSS variables
  lib/       helper thuần
  catalog/   Zod schema + validate + chữ ký rút gọn   ← hợp đồng với Claude
  ui/        primitive stateless (Button, Card, Field, Badge, Value, Text, ToneText)
  stores/    nanostores: source (rows/filter/selection), page state
  blocks/    container: Grid, Section, Ticket, Part, Card · nội dung: Prose, Callout, Cards, Table, Code, List, Gallery, Questions, Facts, Checklist
             · data: StatCards, FilterBar, DataTable, DataChart, Flow, DetailPanel, Form
  renderer/  spec → component (BlockNode), StateBar, loader lúc build (trang + skill từ page store)
  builder/   page builder kéo thả (/builder/): model cây block + undo, schema → form, canvas, inspector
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
