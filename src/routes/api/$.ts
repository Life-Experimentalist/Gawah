import { createFileRoute } from '@tanstack/react-router';
import { api } from '../../server/serve.ts';

export const Route = createFileRoute('/api/$')({ server: { handlers: api } });
