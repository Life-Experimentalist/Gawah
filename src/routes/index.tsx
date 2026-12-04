import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/')({ component: Home });

function Home() {
  return (
    <main>
      <h1>Gawah</h1>
      <p>A witness for spoken deals.</p>
    </main>
  );
}
