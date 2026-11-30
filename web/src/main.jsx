import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import Ledger from './Ledger.jsx';
import PhoneApp from './PhoneApp.jsx';
import Stage from './Stage.jsx';
import { useLocation } from './router.js';

function App() {
  const { path } = useLocation();
  const join = path.match(/^\/j\/([\w-]+)$/);
  if (path === '/ledger') return <Ledger />;
  if (path === '/app' || join) return <div className="mx-auto h-full max-w-md bg-kumo-canvas"><PhoneApp joinId={join?.[1]} /></div>;
  return <Stage />;
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
