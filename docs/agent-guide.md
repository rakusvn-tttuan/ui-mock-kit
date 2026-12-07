# Dựng trang artifact bằng mock-kit (hướng dẫn cho agent)

Thay vì viết tay HTML/CSS cho một báo cáo, agent gửi **một spec JSON nhỏ** (danh sách block của catalog) lên API của
mock-kit; mock-kit kiểm tra spec, lưu (có version), build ra một file HTML tự chứa (CSS/JS inline, đã lọc CSS thừa)
và trả HTML để publish. Sửa sau này chỉ cần gửi JSON Patch vài chục token, không gửi lại cả trang.

Tài liệu này được server trả tại `GET /api/guide` (không cần token), nên agent chỉ cần **URL + token** là tự làm được,
không cần đọc source. Mọi thứ khác cũng hỏi được từ API: chữ ký block (`/api/catalog`), spec mẫu (`/api/templates`),
trang đã có làm ví dụ (`/api/pages`, `/api/pages/<id>`), và lỗi 422 chỉ đúng path sai.

## 1. Kết nối

| | Giá trị |
|---|---|
| API | URL người giao việc đưa (mặc định `http://127.0.0.1:8790`) |
| Xác thực | header `Authorization: Bearer <token>` (trừ `/api/guide`, `/api/setup`) |
| MCP | `POST <API>/mcp` (Streamable HTTP, cùng token) — cùng các tool như MCP stdio; `/api/setup` chỉ cách nối |

```bash
API=http://127.0.0.1:8790; T=<token>; H="Authorization: Bearer $T"
curl -s $API/api/guide                                  # tài liệu này
curl -s -H "$H" $API/api/catalog                        # chữ ký mọi block + Page + Layout
curl -s -H "$H" $API/api/templates/artifact-report      # spec mẫu có tab
curl -s -H "$H" $API/api/skills/debugging/lessons/1-1   # một bài học (skill nằm trong page store)
curl -s -H "$H" -X PUT -H 'content-type: application/json' --data-binary @put.json $API/api/pages/MY-1   # put.json = {"spec": {...}}
curl -s -H "$H" -X PUT --data-binary @step-01.png $API/api/pages/MY-1/assets/step-01.png
curl -s -H "$H" -X POST $API/api/pages/MY-1/build && curl -s -H "$H" $API/api/pages/MY-1/html -o index.html
```

Trên Git Bash (Windows) đặt `MSYS_NO_PATHCONV=1` để đường dẫn `/api/...` không bị đổi.

## 2. Quy trình

1. **Đọc catalog một lần**: `GET /api/catalog` (chữ ký mọi block, text). Không đoán prop.
2. **Lấy template** nếu có loại trang phù hợp: `GET /api/templates` → `GET /api/templates/artifact-report`
   (báo cáo có tab), `bug-report`, `hanbai-investigation`.
3. **Viết spec** (xem §3), id dạng `U00344-V019` (chữ, số, `-`, `_`).
4. **Tạo trang**: `PUT /api/pages/<id>` body `{"spec": {...}}` → 201 `{id, version}` (trang mới: không cần version;
   trang đã có: bắt buộc version, xem §2b).
   422 = spec sai: body `{ error, errors: ["path: lỗi", …] }` → sửa đúng các path đó, gửi lại.
5. **Upload ảnh** (evidence, screenshot): `PUT /api/pages/<id>/assets/<file>` với body là bytes ảnh
   (`curl --data-binary @step-01.png`). Tên file: chữ, số, `.`, `_`, `-`, đuôi png/jpg/gif/webp/svg, ≤ 16 MiB.
   Trong spec tham chiếu bằng **tên file** (`"src": "step-01.png"`), không dùng đường dẫn.
6. **Build**: `POST /api/pages/<id>/build` → `{files, standalone, build, hidden}`; lấy HTML: `GET /api/pages/<id>/html`
   (chỉ trả bản build làm từ **version hiện tại**; 409 = trang đã đổi sau lần build → build lại).
   Mỗi bản build được lưu kèm spec + version: `GET …/builds`, `GET …/builds/<n>` (HTML), `…/builds/<n>/spec`,
   `POST …/builds/<n>/restore` (spec của build đó thành version mới).
7. **Kiểm tra** bằng mắt (screenshot trình duyệt) ít nhất trang đầu, một tab có ảnh, dark mode.
8. **Publish** ngay sau bước 6, bằng đúng HTML của `GET …/html`: index.html + các ảnh (cùng thư mục, cùng tên file) lên nơi đích (vd. claude.ai artifact bằng
   `publish_files`).
   Nếu server có site production (Vercel đọc cùng database): `POST /api/deploy` → 202 `{job}`, khoảng 1–2 phút sau
   trang có ở `<site>/tasks/<id>/`. 501 = server này không nối với production, chỉ publish file.
9. **Sửa**: `GET /api/pages/<id>` (lấy `version`) → `PATCH /api/pages/<id>` body
   `{"ops": [{"op":"replace","path":"/body/0/children/1/text","value":"…"}], "version": <v>}` → build lại.
   409 = có người sửa trước: đọc lại, tính lại path trên spec mới, patch lại. Xem lịch sử `GET …/history`, quay lại `POST …/revert {version}`.

Không gửi lại cả spec cho một thay đổi nhỏ. Không chèn HTML/CSS tự viết vào spec.

**Ẩn khi publish**: block nào cũng nhận `"hidden": true` (giữ trong spec, không có trong bản build). Ẩn:
`{"op":"add","path":"/body/2/hidden","value":true}`; hiện lại: `{"op":"remove","path":"/body/2/hidden"}`.

## 2b. Làm việc cùng page builder (người sửa trên UI) — bắt buộc

Người dùng sửa cùng trang trong page builder (`<site>/builder/`): kéo thả, sửa bảng, ẩn section. Server kiểm tra
hai chiều để không bên nào ghi đè bên kia mà không biết:

| Tình huống | Server làm gì | Agent làm gì |
|---|---|---|
| PUT / PATCH trang đã có **không** gửi `version` | 428 `{version}` | `GET /api/pages/<id>` rồi gửi lại với version đó |
| `version` cũ (builder / agent khác đã lưu sau) | 409 `{version}` | đọc lại spec mới, **áp lại thay đổi của mình lên spec mới** (path có thể đã đổi vì builder kéo thả), gửi version mới. Không ghi đè bằng bản cũ |
| Ghi làm mất `"hidden": true` của block người dùng đã ẩn (gửi spec dựng lại từ bản cũ, thay block bằng bản không có cờ) | 409 `{unhidden: ["body[2] (Section:…)"]}` | giữ cờ `hidden`. Chỉ khi người dùng bảo hiện lại: patch `…/hidden` hoặc gửi `"unhide": true` |
| `GET …/html` khi trang đã đổi sau lần build | 409 `{version, buildVersion}` | `POST …/build` rồi lấy lại. Không publish file HTML cũ trên máy |

Quy tắc:

- Luôn đọc bản mới nhất (`GET /api/pages/<id>`) ngay trước khi sửa và trước khi publish. Không sửa từ bản spec /
  script sinh spec lưu trên máy (vd. `gen-*.cjs`): chúng không có thay đổi người dùng làm trên builder.
- Sửa bằng PATCH nhỏ; PUT cả spec chỉ khi tạo mới hoặc người dùng yêu cầu dựng lại toàn bộ.
- Publish = build từ version hiện tại → `GET …/html` → đăng đúng HTML đó. Báo người dùng: version, số build, số block ẩn.
- `GET …/history` cho biết ai lưu bản nào (`note`: `page builder`, `mcp`, …).

## 2c. Component / template / theme của dự án

Trang có `"project": "<key>"` dùng được component riêng của dự án (`<key>.<Tên>`, ghép từ block catalog), template
và theme (skin chọn bằng `"skin"` ở trang hoặc block). Xem catalog của dự án: `GET /api/catalog?project=<key>`;
template: `GET /api/projects/<key>/templates/<tên>`. Đẩy cả design system sinh từ repo dự án:
`PUT /api/projects/<key>/bundle {bundle, dryRun?, prune?}`. Chi tiết: `docs/projects.md`.

## 3. Spec

```json
{
  "title": "…", "eyebrow": "U00344 · V-019 · Báo cáo", "summary": "1–2 câu kết luận",
  "meta": [{ "label": "Ngày", "value": "2026-12-03" }],
  "layout": { "main": "tabs", "cardsOpen": "first" },
  "body": [
    { "c": "Section", "id": "tong-quan", "toc": "Tổng quan", "title": "Tổng quan", "children": [
      { "c": "Card", "id": "ket-luan", "title": "Kết luận", "sub": "dòng phụ", "children": [ … ] }
    ] }
  ]
}
```

- `layout.main: "tabs"` → mỗi **Section cấp cao nhất có `id`** là một tab; `"grid"` / `"single"` cho trang dài.
- Card = khối gập được (tiêu đề + `sub` hai dòng, chevron). Card lồng Card được.
- Text inline hỗ trợ `**đậm**`, `` `code` ``, `[nhãn](https://…)`. **Nhãn link không được chứa `` ` ``.**

## 4. Chọn block giống bản gốc

| Trong trang gốc | Block |
|---|---|
| Kết luận / cảnh báo nổi bật | `Callout` (tone info/success/warn/danger) |
| Cặp nhãn – giá trị | `Facts` |
| Bảng (có cột trạng thái) | `Table` — ô `{ "t": "OK", "badge": true, "tone": "success" }` |
| Danh sách việc có tick | `Checklist` (chỉ khi gốc là checklist thật; bảng "Mục / Trạng thái" → `Table`) |
| Đoạn văn | `Prose` (`text`: mảng đoạn) |
| Code, diff, log | `Code` (`code`, `file`, `add`/`del` = số dòng tô màu) |
| Bản nháp để copy (issue, comment) | `Code` với `"copy": true, "wrap": true` |
| Sequence / flowchart Mermaid | `Mermaid` (`code` = nguồn mermaid, `caption`) |
| Sơ đồ hộp – mũi tên đơn giản | `Diagram` |
| **Các bước tái hiện có ảnh evidence** | `Steps`, mỗi bước `{ "title", "text", "src": "step-01.png", "alt" }` → timeline đánh số, ảnh thu nhỏ bấm để phóng |
| Lưới ảnh rời | `Gallery` |
| Lệnh terminal + output | `Terminal` |
| Thẻ tóm tắt nhiều mục | `Cards` |
| Bảng so sánh phương án | `Table` (cột = phương án; `Matrix` chỉ dành cho ma trận kề) |

Giữ đúng **loại** block của bản gốc (timeline vẫn là timeline, bảng vẫn là bảng); đừng gộp thành Prose.

## 5. Lỗi hay gặp

| Triệu chứng | Cách xử lý |
|---|---|
| 401 | thiếu / sai bearer token |
| 422 `body/3/children/0/items/2/src: …` | sửa đúng path đó; không có gì được lưu |
| 409 | `version` cũ: `GET` lại rồi patch |
| Ảnh vỡ | chưa upload asset, hoặc `src` có đường dẫn thay vì tên file |
| Mermaid chỉ hiện mã nguồn | trang cần JS + tải mermaid từ cdn.jsdelivr.net (artifact claude.ai cho phép) |
| Tab không hiện | Section cấp cao thiếu `id`, hoặc thiếu `layout` |
| Link hiện thô | nhãn link có `` ` `` |

## 6. Tiết kiệm token

- Đừng đọc HTML gốc có base64 vào context: trích text và ảnh ra file bằng script, rồi upload ảnh qua `assets`.
- Viết spec "khung" với chỗ giữ (`@PRE3`, `@STEPS`) rồi dùng script nhỏ điền nội dung dài (code, log) từ file gốc.
- Sửa bằng PATCH. Ví dụ V-019: HTML gốc ≈ 39k token; khung spec ≈ 10.7k + script điền ≈ 1k; một lần sửa ≈ 80 token.

## 7. Mẫu JSON các block hay dùng

```json
{ "c": "Steps", "items": [
  { "title": "Mở màn hình DB設定", "text": "Đăng nhập bằng user có quyền **DB設定**.", "src": "step-01.png", "alt": "Màn hình DB設定" },
  { "title": "Gửi request đã sửa", "code": "POST /dbFieldEdit/require\neditModelHandover=O:8:\"stdClass\":0:{}" }
] }
{ "c": "Mermaid", "code": "sequenceDiagram\n  Browser->>Server: POST /require\n  Server-->>Browser: 200", "caption": "Luồng hiện tại" }
{ "c": "Code", "file": "issue-ja.md", "copy": true, "wrap": true, "code": "## 概要\n…" }
{ "c": "Code", "file": "src/Foo.php", "add": [3], "del": [2], "code": "<?php\n$x = unserialize($v);\n$x = unserialize($v, ['allowed_classes' => false]);" }
{ "c": "Table", "cols": ["Mục", "Trạng thái"], "rows": [["Tái hiện", { "t": "Xong", "badge": true, "tone": "success" }]] }
{ "c": "Callout", "tone": "warn", "title": "Cần chốt", "text": "Q1: PA1 hay PA2?" }
```
