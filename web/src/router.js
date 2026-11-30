import { useEffect, useState } from 'react';

export function go(path) {
  history.pushState({}, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
}

export function useLocation() {
  const [loc, setLoc] = useState(() => ({ path: location.pathname, search: location.search, hash: location.hash }));
  useEffect(() => {
    const on = () => setLoc({ path: location.pathname, search: location.search, hash: location.hash });
    addEventListener('popstate', on);
    addEventListener('hashchange', on);
    return () => { removeEventListener('popstate', on); removeEventListener('hashchange', on); };
  }, []);
  return loc;
}
