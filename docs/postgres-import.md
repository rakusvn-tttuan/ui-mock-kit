# Chuyển trang và skill sang Postgres

Mọi thứ mock-kit build ra — trang task, ảnh của trang, layout mặc định **và các skill** (manifest, từng bài,
`STORY.md`, app build sẵn) — nằm trong một page store. Store mặc định là file trong repo (`PAGE_STORE=file`);
tài liệu này chuyển nó sang Postgres (Neon, Postgres tự host, Docker) theo một trong hai cách:

| Cách | Khi nào dùng |
|---|---|
| **A. File SQL** (`npm run page -- dump`) | Database ở máy khác / chỉ có `psql`; cần một file để gửi, review, chạy lại; import vào nhiều database |
| **B. Import thẳng** (`npm run page -- import` + `skill-import`) | Máy này kết nối được tới database (`DATABASE_URL`) |

Hai cách cho cùng kết quả: các bảng `mk_*` dưới đây.

## Bảng

| Bảng | Nội dung |
|---|---|
| `mk_pages` | một dòng mỗi trang: `title`, `settings` (layout), `spec` (meta + body), `version` |
| `mk_page_data` | rows của từng nguồn dữ liệu của trang (`data`) |
| `mk_page_versions` | 50 version gần nhất của mỗi trang (spec đầy đủ) |
| `mk_page_assets` | ảnh của trang (`bytea`) |
| `mk_settings` | setting chung (layout mặc định) |
| `mk_skills` | một dòng mỗi skill: `manifest` (= `skills/<id>.json`), `story` (= `STORY.md`), `version` |
| `mk_skill_lessons` | một dòng mỗi bài: `slug` (`1.3` → `1-3`), `position` (thứ tự học), `spec` (page spec của bài) |
| `mk_skill_files` | file của app build sẵn (`public/skills/<id>/app.html`, …) |

Bảng được tạo tự động (`CREATE TABLE IF NOT EXISTS`) bởi file SQL, `npm run db:migrate` và mọi lệnh mở store.

## A. Xuất ra file SQL rồi import bằng `psql`

```bash
# 1. Xuất từ store hiện tại (mặc định: file trong repo) — không cần database
npm run page -- dump --out mock-kit.sql
#    tuỳ chọn: chỉ vài trang `dump TASK-001 TASK-002`, bỏ ảnh/app `--no-assets`, bỏ skill `--no-skills`

# 2. Import (một transaction; lỗi ở đâu thì không ghi gì)
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f mock-kit.sql
```

- File chạy lại được nhiều lần: dòng nào đã có thì được cập nhật, trang / skill đã có lên version kế tiếp (lịch sử
  cũ trong database được giữ).
- Không có `psql`: dán file vào SQL Editor của Neon / Supabase, hoặc
  `docker run --rm -i postgres:17 psql "$DATABASE_URL" -v ON_ERROR_STOP=1 < mock-kit.sql`.
- File chứa ảnh và app dạng hex (`--no-assets` để file nhỏ; ảnh trang vẫn ở `public/tasks/`, app ở `public/skills/`).
- `dump` đọc từ store đang cấu hình, nên cũng dùng để **sao chép** SQLite → Postgres hay Postgres → Postgres khác
  (`PAGE_STORE=sqlite npm run page -- dump`).

## B. Import thẳng vào database đang cấu hình

```bash
# .env
PAGE_STORE=postgres
DATABASE_URL=postgres://user:pass@host:5432/db
# PG_TRANSPORT=websocket    # Neon qua cổng 443 khi mạng chặn 5432

npm run page -- import          # tasks/*.json → mk_pages (+ ảnh khi seed, xem dưới)
npm run page -- skill-import    # skills/ + public/skills/<id>/ → mk_skills, mk_skill_lessons, mk_skill_files
npm run page -- info            # kiểm tra: store, số trang
npm run page -- skills          # id  version  số bài  tiêu đề
```

Mỗi trang / skill được validate như `npm run check` trước khi ghi; skill sai (bài thiếu Quiz trong skill `gated`,
người nói không có trong `STORY.md`…) bị báo `✗` và không được ghi.

Database **trống** thì không cần chạy gì: `npm run db:migrate` (chạy trong build Vercel và khi container Docker khởi
động) tự seed trang từ `tasks/` và skill từ `skills/` (chỉ khi store chưa có skill nào; `MOCKKIT_SEED=0` để tắt).

## Sau khi chuyển

```bash
npm run check     # validate mọi trang và skill trong database
npm run build     # site đọc trang + skill từ database (dist/skills/… dựng từ mk_skill_lessons)
```

- Sửa một bài: `PUT /api/skills/<id>/lessons/<slug>` (`{ spec, version? }`), hoặc mở bài trong page builder
  (`/builder/` → Mở… → Bài học skill), hoặc sửa file rồi `skill-import <id>` lại.
- Cả skill: `GET / PUT / DELETE /api/skills/<id>` (`{ skill: { manifest, lessons, story? }, version? }`).
- Đưa ngược về file (review, commit): `npm run page -- skill-export [ids…] [--dir <thư mục gốc>]` và
  `npm run page -- export [ids…]`.
- Trên Vercel: build đọc skill từ Neon giống trang; `db:migrate` ghi app build sẵn trong `mk_skill_files` ra
  `public/skills/` trước khi build.

## Lỗi hay gặp

| Lỗi | Cách xử lý |
|---|---|
| `PAGE_STORE=file already reads skills/` | `skill-import` / `import` cần store SQL: đặt `PAGE_STORE=postgres` (hoặc `sqlite`) |
| `skill "x" is at version N` (409) | có người sửa trước: đọc lại rồi gửi lại, hoặc bỏ `version` để ghi đè |
| `invalid skill …` (422) | danh sách `errors` chỉ đúng path cần sửa, giống `npm run check` |
| `psql: … SSL` với Neon | thêm `?sslmode=require` vào `DATABASE_URL` |
| Cổng 5432 bị chặn | dùng SQL Editor của Neon cho cách A, `PG_TRANSPORT=websocket` cho cách B |
