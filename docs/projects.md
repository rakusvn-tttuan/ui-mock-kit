# Component, template và theme theo dự án (issue #23)

Một dự án (ví dụ `cq`) có thể thêm vào catalog chung, **không sửa code lõi**:

| Loại | Là gì | Lưu ở |
|---|---|---|
| **theme** | design token theo từng *skin* (vd. `doc` cho trang tài liệu, `game` cho UI game), mỗi skin có màu sáng / tối | `mk_project_items` (SQL) hoặc `projects/<p>/themes/theme.json` (file) |
| **component** | block ghép từ block có sẵn, định nghĩa bằng JSON (`cq.Decision`, `cq.FlowCard`…) | như trên, `components/<tên>.json` |
| **template** | spec trang mẫu của dự án; project `_` = template dùng chung | như trên, `templates/<tên>.json`; `_` ở driver file = `templates/` của kit |

Trang dùng chúng bằng `"project": "cq"`. Khi validate / build, component được **mở rộng thành block gốc trước**, nên
render, `hidden`, mục lục, tab không đổi. Không có code hay CSS tự do nào được nạp từ DB: component chỉ ghép block
catalog, theme chỉ nhận token có tên sẵn với giá trị theo mẫu chặt (màu hex / rgb / hsl / oklch, độ dài px / rem / em,
tên font).

Ví dụ đầy đủ theo comment của dự án `cq`: [`examples/cq.bundle.json`](examples/cq.bundle.json) (2 skin, 5 component,
4 template).

## Tool MCP

| Tool | Việc |
|---|---|
| `list_catalog(project?)` | catalog + component của dự án + các skin |
| `get_component(name, project?)` | block catalog: JSON Schema; component dự án: định nghĩa, chữ ký, **ví dụ đã mở rộng** thành block gốc |
| `get_template(name?, project?)` | template của dự án trước, rồi template chung trong store, rồi `templates/` của kit; kèm version |
| `save_template(project, name, spec, version?)` | validate như trang (có component / theme của dự án) rồi lưu |
| `save_component(project, definition, version?)` | kiểm định nghĩa, mở rộng + validate `example`, lưu; trả về block đã mở rộng |
| `save_theme(project, theme?, version?)` | không có `theme` → xem theme hiện tại; có → validate, không cho bỏ skin đang được trang / component dùng |
| `import_project(project, bundle, prune?, dryRun?)` | đẩy cả design system `{theme?, components?, templates?}` một lần; validate toàn bộ, lỗi thì không ghi gì |
| `export_project(project)` | xuất lại bundle |
| `list_projects(project?)` | các dự án / các mục của một dự án và version |
| `delete_project_item(project, kind, name?)` | xoá một mục |

Ghi đè mục đã có cần `version` đã đọc (thiếu → 428 / "Version required", cũ → 409 / "Conflict"), như trang.
`import_project` không cần version: bundle sinh từ repo dự án là nguồn duy nhất; mục không đổi giữ nguyên version.

HTTP tương ứng: `/api/projects`, `/api/projects/:p[/catalog|/bundle|/theme|/components/:name|/templates/:name]`,
`/api/catalog?project=p`, `/api/templates?project=p` (xem đầu `mcp/http.ts`).

## Định nghĩa component

```json
{
  "name": "cq.Decision",
  "doc": "Một mục hỏi–đáp: câu hỏi, trả lời, đã chốt / chờ",
  "props": {
    "q": { "type": "string" },
    "a": { "type": "string", "optional": true },
    "status": { "type": "enum", "values": ["done", "wait"], "default": "wait" },
    "refs": { "type": "array", "items": { "type": "string" }, "optional": true }
  },
  "body": [{
    "c": "Card", "title": "{{q}}",
    "sub": { "$map": "status", "cases": { "done": "✅ Đã chốt" }, "default": "⏳ Chờ" },
    "children": [
      { "$if": "a", "then": { "c": "Prose", "text": "{{a}}" }, "else": { "c": "Callout", "tone": "warn", "text": "Chưa có câu trả lời." } },
      { "$if": "refs", "then": { "c": "List", "items": "{{refs}}" } }
    ]
  }],
  "example": { "q": "Ô đồ có xếp chồng không?", "a": "Có, tối đa 99.", "status": "done" }
}
```

- Kiểu prop: `string | number | boolean | enum (values) | array (items) | object (props)`; `optional`, `default`, `doc`.
  Tên `c`, `hidden`, `skin`, `children` để dành.
- `"slot": true` → instance nhận `children` (Block[], bắt buộc ≥ 1), đặt vào chỗ `{"$slot": true}` trong body.
  `"slot": "optional"` → được bỏ `children` (luồng không có mục phụ), `$slot` khi đó không sinh gì.
- Prop `boolean` gán thẳng vào prop của block bằng cả chuỗi: `"open": "{{open}}"` (giữ kiểu boolean, như số và mảng).
  Prop tuỳ chọn không truyền → key bị bỏ, block dùng mặc định của nó.
- Trong `body`:
  - `"{{x}}"` (cả chuỗi) → chính giá trị (mảng, số…); prop tuỳ chọn thiếu → bỏ key.
  - `"… {{x.y}} …"` → chèn dạng chữ.
  - `{"$each": "items", "as": "it", "do": X}` → lặp trong mảng (`$index`, `$number`). `do` là **mảng** thì được
    trải phẳng (mỗi phần tử nguồn thành nhiều phần tử). Cần mỗi phần tử nguồn thành **một** mảng (hàng của `Table`)
    thì thêm `"item": true`:
    `"rows": {"$each": "errors", "as": "e", "item": true, "do": ["{{e.code}}", "{{e.when}}"]}`
    (không có `item` thì phải viết `"do": [["{{e.code}}", "{{e.when}}"]]`; quên thì lỗi `rows[0]: expected array, received string`).
  - `{"$if": "x", "eq"?: v, "then": X, "else"?: Y}`, `{"$map": "x", "cases": {…}, "default"?: …}`.
  - `{"$join": [...], "sep": "\n"}` → ghép thành một chuỗi (vd. code Mermaid sinh từ `steps`).
- Component được dùng component khác của cùng dự án (tối đa 8 tầng).
- Component gắn dữ liệu (DataTable, DataChart, StatCards, FilterBar, DetailPanel, Form): `example` đứng một mình, không có `data`,
  nên khi kiểm tra example mọi `source` đều được coi là đã khai báo; trang / template dùng component vẫn phải khai
  báo nguồn trong `data`.
- Lỗi chỉ về instance: `body[2].q: …`; lỗi bên trong phần mở rộng: `body[2]<cq.FlowCard>[0].children[1]…`.

## Theme và skin

```json
{ "default": "doc", "skins": {
  "doc":  { "light": { "primary": "#2f6f4f" }, "dark": { "primary": "#8fd1ad" } },
  "game": { "density": "compact", "tokens": { "radius": "3px", "font": "\"Be Vietnam Pro\", sans-serif" },
            "light": { "bg": "#2b1d12", "surface": "#3c2a1a", "text": "#f3e6c8" } } } }
```

- Token màu: `bg, surface, surface2, border, text, textMuted, primary, primaryText, codeBg, danger(Bg), warn(Bg),
  success(Bg), info(Bg), neutral(Bg)`; token khác: `font, fontMono, fsSm…fs2xl, s1…s6, radius, radiusSm, shadow`;
  `density: compact | normal | roomy`.
- Màu `light` chỉ áp ở chế độ sáng, `dark` ở chế độ tối (theo hệ thống hoặc nút đổi theme của artifact frame); skin
  không khai báo `dark` thì dùng bảng tối của kit.
- Chưa có token cho màu chuyển (gradient): token là giá trị đơn cho biến CSS mà block dùng làm màu nền / chữ.
- Trang chọn skin bằng `"skin"` (mặc định `default` của theme); block nào cũng nhận `"skin"` để đổi riêng nó
  (vd. mock màn hình game trong trang tài liệu).

## Widget (tầng 3: component có code)

Component chỉ ghép block catalog. Khi cần hành vi mới (bản đồ, thư viện JS, canvas, vị trí người xem), project lưu một
**widget**: HTML / JS của nó chạy trong iframe `sandbox="allow-scripts"` (không `allow-same-origin` → origin opaque, không
đọc được cookie, token, DOM, storage của trang) dưới CSP sinh từ `capabilities`. Mã: `src/catalog/widget.ts` (schema,
CSP, bridge), `src/blocks/Widget.svelte` (phía trang). Board thảo luận: trang `MK-WIDGETS`.

```json
{
  "name": "travel.LiveMap", "doc": "Bản đồ các điểm…",
  "props": { "stops": { "type": "string" }, "positions": { "type": "string", "optional": true }, "refresh": { "type": "number", "optional": true } },
  "sources": ["stops", "positions"],
  "capabilities": { "net": ["https://unpkg.com", "https://tile.openstreetmap.org"], "geolocation": true, "write": ["positions"], "popups": true },
  "html": "<div id=\"map\"></div><script>mk.on('rows', ({ source, rows }) => …)</script>",
  "height": 480, "example": { "stops": "stops" }
}
```

- Trang dùng như component: `{"c": "travel.LiveMap", "stops": "stops"}` với `"project": "travel"`; validate mở rộng thành
  block nội bộ `Widget` (viết `Widget` thẳng trong spec bị từ chối). Prop `refresh` (nếu có) = giây giữa hai lần đọc lại source.
- `html` = phần thân (markup, `<style>`, `<script>`, ≤ 512 KB); trang thêm `<head>`, CSP và `window.mk`:
  `mk.on('init' | 'rows' | 'location', fn)`, `mk.props`, `mk.rows[source]`, `mk.theme.vars` (token CSS, đặt sẵn trên `:root`),
  `mk.select(source, index)` (DataTable / DetailPanel cùng source theo), `mk.add(source, row)` (chỉ source trong `write`),
  `mk.locate()`, `mk.open(url)` (`popups`), `mk.resize(px)`,
  `mk.fullscreen(true | false)` (khung phủ cả cửa sổ; widget phải tự có nút thoát).
- **Duyệt:** widget nhận dữ liệu (`sources`) hoặc xin `net` / `geolocation` / `write` / `popups` phải được người duyệt:
  `npm run page -- widget-approve travel.LiveMap [--by tên]` (chỉ có ở CLI, không qua MCP / API). Lưu lại widget = mất duyệt;
  chưa duyệt thì trang hiện ô "chờ duyệt". Lý do duyệt cả widget chỉ đọc dữ liệu: khung luôn tự điều hướng được tới URL bất kỳ
  (CSP không chặn), nên dữ liệu đã đưa vào có thể bị mang ra ngoài.
- MCP `save_widget` / `get_widget`; HTTP `GET|PUT|DELETE /api/projects/:p/widgets[/:name]`; `list_catalog(project)` liệt kê widget.
- **Widget không gửi Referer** (origin opaque): dịch vụ đòi Referer sẽ chặn. Ví dụ tile `tile.openstreetmap.org` trả ảnh
  "Access blocked — tile usage policy" (mã 200, nên không thấy lỗi trong console); dùng nguồn không cần Referer (Esri
  `server.arcgisonline.com`, giữ dòng ghi công) hoặc proxy qua server.
- Ví dụ đầy đủ (pilot PQ-TRIP, Leaflet + tile Esri): [`examples/travel.LiveMap.widget.json`](examples/travel.LiveMap.widget.json)
  → `save_widget("travel", <file>)`.
- Chưa có: page builder (form props, preview), Google Maps (cần key giới hạn referrer — chưa thử trong origin opaque).

Block `Embed` (không cần widget): iframe của trang ngoài trong danh sách `EMBED_ALLOW` (`src/catalog/blocks.ts`: Google Maps
embed, OpenStreetMap, YouTube, Vimeo, Google Docs / Calendar, Looker Studio), chạy cả trên trang tĩnh.

## Page builder

Trang có `"project"`: builder tải bundle của dự án qua API, component hiện ở nhóm **Component của dự án** trong bảng
chọn, sửa thuộc tính ở bảng bên phải, canvas vẽ phần đã mở rộng. Template chung lưu vào store (không ghi file trong
container nữa); lần đầu ghi đè template đã có, builder hỏi xác nhận version.

Template trong store hiện ở cả hai nơi, cạnh template của kit (`templates/*.json`):

- **Trang chủ, tab Template**: template chung (`_`, trùng tên thì thay file của kit, như `get_template`) và template của
  từng dự án với id `<dự án>.<tên>` (trang xem trước `/templates/hub.dashboard/`); bật "Gom nhóm theo dự án" để tách
  nhóm. Container build lại trang chủ khi store đổi. Template trong store không còn hợp lệ (catalog / component đổi)
  bị bỏ qua kèm cảnh báo khi build, không làm hỏng cả site. Đổi dự án ở trang chủ chỉ áp cho template chung.
- **Builder, Mở → Template**: nhóm *Kit*, *Chung (store)*, *Dự án <p>* (lấy lúc mở qua `GET /api/templates?store=1`).
  "Sửa template" lưu về đúng chỗ: `PUT /api/projects/<p>/templates/<tên>` hoặc `PUT /api/templates/<tên>` (chung), có
  version. Hộp Lưu thành… có ô **Dự án** (trống = template chung). Link `/builder/#open=template:hub.dashboard` mở thẳng.

## Catalog gốc dùng được trong component

- `info` trên `Section` / `Card`: nút ⓘ mở popup hướng dẫn dài (popover gốc của trình duyệt, chạy không cần JS).
- Chữ trong spec: `[[đã chốt|success]]` → badge; link `page:<id>#anchor` → trang khác của site (ghi tương đối
  `../<id>/#anchor`, đúng cả trên site lẫn khi xuất `tasks/<id>/index.html`); anchor có dấu, `?query`, `./x`, `../x`.
- Mermaid chỉ vẽ khi khối hiện ra (Card gập, tab ẩn không còn lỗi `width NaN`).
- `UiMock`: mock tĩnh một màn hình app / game — khung cửa sổ (title, tab), các dòng `rows` theo `kind`: `text`,
  `slots` (ô vật phẩm: icon / ảnh, số lượng, trống, khoá, đang chọn), `buttons`, `progress`, `chips`, `stats`, `list`,
  `image`, `divider`; thêm `toast` và `dialog` phủ trên. Màu, font, bo góc lấy hết từ token nên đổi `"skin"` là đổi
  phong cách (vd. so sánh 2 phong cách: `Grid` 2 cột, mỗi cột một `UiMock` với skin khác).
- Container: site tự build lại vài giây sau khi store đổi (trang chủ cập nhật), HTML trả `cache-control: no-cache`.

## Chưa làm (theo issue)

- Tầng 3 (`packs/<project>/` với `.svelte` riêng): vẫn là code qua PR. Mock UI không cần tới tầng này: `cq.UiMock`
  trong ví dụ là component tầng 2 (JSON) bọc block `UiMock` với skin `game`, thêm / sửa qua `save_component` không
  cần build lại code.
- Build tự chứa cho trang có block dữ liệu; token gradient.
