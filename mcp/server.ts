// MCP server over stdio (Claude Code starts it from .mcp.json). Tools: mcp/tools.ts; the same tools are served
// over Streamable HTTP at /mcp by the API server (scripts/api.ts, the container).
// Pages live in the page store chosen by .env (PAGE_STORE=file|sqlite|postgres, see db/index.ts).
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { openStore } from '../db/index.ts';
import { createMcpServer } from './tools.ts';

await createMcpServer(await openStore()).connect(new StdioServerTransport());
