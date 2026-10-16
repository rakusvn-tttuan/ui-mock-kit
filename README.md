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
mcp/         MCP server, JSON Patch, truy cập file, inspect/import HTML
scripts/     check-boundaries, validate-tasks, import-html
.claude/skills/rebuild-page/   playbook cho agent khi dựng lại trang có sẵn
```

Muốn thêm block: thêm schema vào `catalog/blocks.ts`, component vào `blocks/`, và 1 dòng vào `renderer/registry.ts`.
