import { Navigate, createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { readSession } from '../client/api.ts';
import { privateHead } from '../client/site.ts';
import { DealScreen } from '../client/ui/DealScreen.tsx';

export const Route = createFileRoute('/d/$id')({ ssr: false, head: () => privateHead('Your deal | Gawah'), component: Deal });

function Deal() {
  const { id } = Route.useParams();
  const [session] = useState(readSession);
  if (!session) return <Navigate to="/" />;
  // A new deal is a new screen: nothing from the last one carries over.
  return <DealScreen key={id} id={id} session={session} />;
}
