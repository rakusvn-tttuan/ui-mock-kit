# Kết nối tới mock-kit tại {{BASE}}

Trang này do server tự sinh (`GET /api/setup`), địa chỉ đã điền sẵn. Hướng dẫn đầy đủ: `docs/container.md` trong repo.

{{TOKEN_NOTE}}

## Claude Code: plugin (MCP + skill quy trình dựng trang) — khuyên dùng

```bash
curl -fsSL {{BASE}}/api/setup.sh | sh      # Windows: chạy trong Git Bash / WSL
export MOCKKIT_API_TOKEN=…                  # nếu server cần token (đặt trong shell profile)
```

Script ghi một marketplace cục bộ (`~/.mock-kit/claude-marketplace`, đổi bằng `MOCKKIT_PLUGIN_DIR`) rồi chạy
`claude plugin marketplace add` + `claude plugin install mock-kit@mock-kit`. Mở lại Claude Code, rồi:
`/mock-kit:pages` (quy trình) hoặc hỏi thẳng "dựng trang báo cáo cho TASK-123". `/mcp` để xem kết nối.

Có repo mock-kit (git) thì thay vì script: `claude plugin marketplace add <URL git hoặc thư mục repo>` +
`claude plugin install mock-kit@mock-kit`, rồi `export MOCKKIT_URL={{BASE}}`.

## Claude Code: chỉ MCP (một lệnh)

```bash
claude mcp add --transport http mock-kit {{BASE}}/mcp{{AUTH}} --scope user
```

## Agent khác (Codex, Cursor, script, CI)

| Cần | Ở đâu |
|---|---|
| Quy trình + map block + lỗi hay gặp | `{{BASE}}/api/guide` |
| Chữ ký block | `{{BASE}}/api/catalog` |
| MCP Streamable HTTP (stateless, JSON) | `{{BASE}}/mcp` |
| REST: trang, bản build, phiên bản, skill | `{{BASE}}/api/pages`, `/api/pages/<id>/builds`, `/api/skills` |
| Page builder kéo thả (site) | `<site>/builder/` |

Quy ước cho agent đọc file trong repo: `AGENTS.md` (gốc repo).
