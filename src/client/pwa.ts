// Install, update and offline state for the installed app. The service worker is public/sw.js.
// It runs in the built app only: in dev a worker would hide changes.

interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}

let deferred: InstallEvent | null = null;
let waiting: ServiceWorker | null = null;
let version = 0;
let started = false;
let reloading = false;
const listeners = new Set<() => void>();

const emit = (): void => {
  version += 1;
  listeners.forEach((listener) => listener());
};

export const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const snapshot = (): number => version;
export const canInstall = (): boolean => deferred !== null;
export const updateReady = (): boolean => waiting !== null;

export const isStandalone = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** iPhone Safari has no install prompt: the person has to use Share, then Add to Home Screen. */
export const needsIosHint = (): boolean =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) && !isStandalone();

export async function install(): Promise<void> {
  const event = deferred;
  if (!event) return;
  deferred = null;
  emit();
  await event.prompt();
}

export function applyUpdate(): void {
  waiting?.postMessage({ type: 'SKIP_WAITING' });
}

function watch(registration: ServiceWorkerRegistration): void {
  const found = (): void => {
    if (registration.waiting && navigator.serviceWorker.controller) {
      waiting = registration.waiting;
      emit();
    }
  };
  found();
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') found();
    });
  });
}

export function startPwa(): void {
  if (started || typeof window === 'undefined') return;
  started = true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as InstallEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    emit();
  });
  window.addEventListener('online', emit);
  window.addEventListener('offline', emit);

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // Reload once, and only when the person asked for the new version.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (waiting && !reloading) {
      reloading = true;
      location.reload();
    }
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).then((registration) => {
      watch(registration);
      // A phone app can stay open for days: look for a new version when it comes back to the front.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void registration.update().catch(() => undefined);
      });
    }, () => undefined);
  });
}
