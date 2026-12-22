// Servidor MCP local (stdio), para Claude Desktop, Claude Code, Muse Code y otros clientes locales.
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { crearServidor } from './server.js';

await crearServidor().connect(new StdioServerTransport());
