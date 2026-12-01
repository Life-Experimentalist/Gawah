import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import Landing from './Landing.jsx';
import Ledger from './Ledger.jsx';
import PhoneApp from './PhoneApp.jsx';
import Stage from './Stage.jsx';
import { useLocation } from './router.js';

function App() {
  const { path } = useLocation();
  const join = path.match(/^\/j\/([\w-]+)$/);
  if (path === '/ledger') return <div className="gw min-h-full"><Ledger /></div>;
  if (path === '/app' || join || /^\/playground\/[a-z0-9]{6,16}\/?$/i.test(path)) return <div className="gw mx-auto h-full max-w-md lg:max-w-none"><PhoneApp joinId={join?.[1]} /></div>;
  // The stage used to live at "/". Links with story parameters (?s=, ?auto=, ?pace=) still land on it.
  const legacyStage = path === '/' && ['s', 'auto', 'pace'].some((k) => new URLSearchParams(location.search).has(k));
  if (path === '/stage' || legacyStage) return <div className="gw min-h-full"><Stage /></div>;
  return <Landing />;
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);

// Installable, and opens offline. Only on the app pages, and only over https or localhost.
if ('serviceWorker' in navigator && /^\/(app|j\/)/.test(location.pathname)) {
  addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
