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
| `list_catalog` | Liệt kê block, mỗi block 1 dòng (khoảng 300 token cho cả catalog) |
| `get_component` | Trả schema đầy đủ của 1 block, chỉ gọi khi cần |
| `list_pages` / `get_page` | Xem danh sách task / spec hiện tại |
| `create_page` | Validate rồi lưu `tasks/<id>.json`. Lỗi trả dạng `body[1].cols: …` |
| `patch_page` | Sửa spec bằng JSON Patch, không phải gửi lại cả spec |
| `build` | Build ra HTML tĩnh |

Ví dụ prompt: *"Tạo mock cho TASK-123: danh sách sản phẩm, lọc theo danh mục, click vào thì xem chi tiết."*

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

Các block có cùng `source` sẽ dùng chung state: lọc, chọn dòng, thêm mới. Ví dụ: FilterBar lọc thì DataTable và StatCards cập nhật theo, click một dòng thì DetailPanel hiện chi tiết, submit Form thì bảng có thêm dòng mới. Trên mỗi trang có thanh **ready / loading / empty / error** để reviewer xem trước mọi trạng thái của UI.

## Kiến trúc

Xem bảng layer trong [CLAUDE.md](CLAUDE.md). Bảng này được kiểm tra tự động bởi `scripts/check-boundaries.ts`.

```
src/
  tokens/    CSS variables
  lib/       helper thuần
  catalog/   Zod schema + validate + chữ ký rút gọn   ← hợp đồng với Claude
  ui/        primitive stateless (Button, Card, Field, Badge, Value)
  stores/    nanostores: source (rows/filter/selection), page state
  blocks/    StatCards, FilterBar, DataTable, DetailPanel, Form, Callout
  renderer/  spec → component, StateBar, loader lúc build
  layouts/ pages/
tasks/       spec từng task + mock/
mcp/         MCP server, JSON Patch, truy cập file tasks
scripts/     check-boundaries, validate-tasks
```

Muốn thêm block: thêm schema vào `catalog/blocks.ts`, component vào `blocks/`, và 1 dòng vào `renderer/registry.ts`.
