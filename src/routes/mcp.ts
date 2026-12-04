import { createFileRoute } from '@tanstack/react-router';
import { mcp } from '../server/serve.ts';

export const Route = createFileRoute('/mcp')({ server: { handlers: mcp } });
