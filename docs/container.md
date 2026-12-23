# mock-kit trong Docker: MCP, guide, plugin Claude Code

Một container chạy **API cho agent** (`:8790`, bắt buộc token) và **site đã build** (`:8787`, mật khẩu
`PREVIEW_PASSWORD`, có trang chủ dạng gallery và page builder `/builder/`). Agent nối vào bằng MCP qua HTTP; Claude Code
cài plugin bằng một lệnh. Không cần clone repo trên máy dùng.

## 1. Chạy container

```bash
export MOCKKIT_API_TOKEN=$(openssl rand -hex 24)     # giữ lại: agent cần token này
docker compose up --build -d                          # SQLite trên volume "data"
curl -s http://127.0.0.1:8790/api/setup               # hướng dẫn nối, địa chỉ đã điền sẵn (không cần token)
```

Postgres, volume, proxy TLS: xem README › Chạy bằng Docker.

## 2. Những gì container phục vụ

| Đường dẫn | Token | Nội dung |
|---|---|---|
| `GET /api/setup` | không | cách nối Claude Code / agent khác tới **chính server này** (Markdown) |
| `GET /api/setup.sh` | không | script cài plugin Claude Code (URL server đã điền làm mặc định) |
| `GET /api/guide` | không | quy trình dựng trang cho agent (`docs/agent-guide.md`) |
| `POST /mcp` | có | MCP Streamable HTTP, stateless: list_catalog, get_template, create_page, patch_page, build, page_builds, page_history, inspect_html, import_assets, list_skills, get_lesson, save_lesson… |
| `/api/…` | có | REST (README › HTTP API) |
| `:8787/` , `:8787/builder/` | mật khẩu | gallery các trang, page builder kéo thả (gọi API qua chính origin của site) |

**Một hostname cho tất cả**: site `:8787` chuyển tiếp `/mcp` và `/api/*` (trừ `/api/rows`) sang API `:8790`, không qua
mật khẩu site (API tự kiểm tra bearer token). Đưa ra Internet chỉ cần trỏ hostname (Cloudflare tunnel, reverse proxy)
vào `:8787`: `https://<host>/` là site, `https://<host>/mcp` là MCP, `https://<host>/api/setup` là hướng dẫn.
`MOCKKIT_API_PROXY=0` để tắt, hoặc đặt URL khác của API.
`/api/rows` vẫn cần mật khẩu site, trừ **đọc** (`GET`) kèm `Authorization: Bearer $MOCKKIT_API_TOKEN`: agent đọc được
dòng người duyệt đã lưu trên trang (vd quyết định ở bảng duyệt). Ghi / xoá rows vẫn chỉ qua mật khẩu.

Qua HTTP, `inspect_html` / `import_assets` nhận **HTML** (`html`), không đọc file trên server (`path` bị tắt).

## 3. Claude Code

**Plugin (MCP + skill `/mock-kit:pages`)** — trên máy dùng Claude Code:

```bash
curl -fsSL http://127.0.0.1:8790/api/setup.sh | sh     # Windows: Git Bash / WSL
export MOCKKIT_API_TOKEN=<token của container>         # đặt trong ~/.bashrc / biến môi trường người dùng
# container ở máy khác: export MOCKKIT_URL=https://mock-kit.example   (script đã điền URL lúc tải)
```

Script ghi marketplace cục bộ `~/.mock-kit/claude-marketplace/` (`MOCKKIT_PLUGIN_DIR` để đổi) rồi chạy
`claude plugin marketplace add` + `claude plugin install mock-kit@mock-kit`. Chạy lại để cập nhật. Không có CLI
`claude` trên PATH thì trong Claude Code gõ `/plugin marketplace add <thư mục>` và `/plugin install mock-kit@mock-kit`.

Plugin gồm (nguồn: `plugins/mock-kit/` trong repo, marketplace `.claude-plugin/marketplace.json`):

- `.mcp.json`: server `mock-kit`, `type: http`, URL `${MOCKKIT_URL}/mcp`, header `Bearer ${MOCKKIT_API_TOKEN}`.
- `skills/pages/SKILL.md`: quy trình (trang mới, dựng lại từ HTML / artifact, sửa bảng, ẩn khi publish, bản build).

Có quyền đọc repo (git) thì cài thẳng: `claude plugin marketplace add <URL git của repo>` →
`claude plugin install mock-kit@mock-kit`, rồi đặt `MOCKKIT_URL` + `MOCKKIT_API_TOKEN`.

**Chỉ MCP** (không skill):

```bash
claude mcp add --transport http mock-kit http://127.0.0.1:8790/mcp \
  --header "Authorization: Bearer $MOCKKIT_API_TOKEN" --scope user
```

Kiểm tra: trong Claude Code `/mcp` → `mock-kit` connected; hỏi "liệt kê các trang mock-kit".

## 4. Agent khác

- Có MCP (Codex, Cursor, Gemini CLI…): khai báo server HTTP `http://<host>:8790/mcp` với header `Authorization`.
- Không MCP: đọc `GET /api/guide` rồi gọi REST. Quy ước chung cho agent: `AGENTS.md` ở gốc repo.

## 5. Bản build, phiên bản, ẩn khi publish

- `build(id)` / `POST /api/pages/<id>/build` lưu bản build (HTML + spec + version) vào store; trong container nằm
  trong database (SQLite volume `data` hoặc Postgres). `page_builds(id)`, `GET /api/pages/<id>/builds`.
- Page builder → **Lịch sử**: xem bản build, mở spec của nó để sửa, khôi phục; **Mở… → HTML đã build** mở lại một
  file `index.html` đã tải về (spec nhúng trong file trỏ về đúng phiên bản trong store).
- `"hidden": true` trên block bất kỳ: giữ trong spec, không có trong bản build.
- Ảnh trang mới upload (`PUT …/assets/…`) có trong bản build ngay; trên site `:8787` sau lần build cả site kế tiếp
  (`POST /api/build` hoặc khởi động lại container).

## 6. Bảo mật

- Port chỉ mở trên `127.0.0.1` (compose). Đưa ra ngoài: trỏ reverse proxy HTTPS / tunnel vào `:8787` (đủ cho cả API và MCP); `/api/setup*` đọc
  `X-Forwarded-Proto/Host` để in đúng URL (host lạ → về `http://127.0.0.1:8790`).
- Token chỉ đi trong header; plugin đọc nó từ biến môi trường, không ghi vào file.
- `/preview/` (không token) chỉ bật khi API nghe localhost, nên tắt trong container.
