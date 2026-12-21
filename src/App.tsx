import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, authFetch } from './lib/firebase.ts';
import { AdminPanel } from './pages/AdminPanel.tsx';
import { FarmerApp } from './pages/FarmerApp.tsx';
import type { UserProfile } from './types/platform.ts';

function isAdminPath(): boolean {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return (
    path === '/admin' ||
    path.startsWith('/admin/') ||
    hash === '#admin' ||
    hash === '#/admin' ||
    params.get('panel') === 'admin'
  );
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [profileSyncing, setProfileSyncing] = useState(false);
  const [onAdminRoute, setOnAdminRoute] = useState<boolean>(() => isAdminPath());

  const switchRoute = (toAdmin: boolean) => {
    const targetUrl = toAdmin ? '/admin' : '/';
    if (window.location.pathname !== targetUrl || window.location.hash || window.location.search) {
      window.history.pushState({}, '', targetUrl);
    }
    setOnAdminRoute(toAdmin);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    const handleRouteSync = () => setOnAdminRoute(isAdminPath());
    const handleShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        switchRoute(!isAdminPath());
      }
    };
    window.addEventListener('popstate', handleRouteSync);
    window.addEventListener('hashchange', handleRouteSync);
    window.addEventListener('keydown', handleShortcut);
    return () => {
      window.removeEventListener('popstate', handleRouteSync);
      window.removeEventListener('hashchange', handleRouteSync);
      window.removeEventListener('keydown', handleShortcut);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (!fbUser) {
        setFirebaseUid(null);
        setUserProfile(null);
        setProfileSyncing(false);
        setAuthReady(true);
        return;
      }
      setFirebaseUid(fbUser.uid);
      setProfileSyncing(true);

      const maxAttempts = 3;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (!active) return;
        try {
          let resp = await authFetch('/api/auth/sync', { method: 'POST' });
          if (resp.status === 401 && attempt === 1) {
            await fbUser.getIdToken(true);
            resp = await authFetch('/api/auth/sync', { method: 'POST' });
          }
          if (resp.ok) {
            const data = await resp.json();
            if (active) {
              setUserProfile(data.user ?? null);
            }
            break;
          }
          if (resp.status < 500 || attempt === maxAttempts) {
            console.warn('Session sync returned status:', resp.status);
            break;
          }
        } catch (err) {
          if (attempt === maxAttempts) {
            const msg = err instanceof Error ? err.message : String(err);
            console.warn('Session sync deferred after retries:', msg);
            break;
          }
        }
        await sleep(attempt * 700);
      }

      if (active) {
        setProfileSyncing(false);
        setAuthReady(true);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  if (onAdminRoute) {
    return (
      <AdminPanel
        authReady={authReady}
        firebaseUid={firebaseUid}
        userProfile={userProfile}
        onUserProfileChange={setUserProfile}
        onBackToFarmer={() => switchRoute(false)}
      />
    );
  }

  return (
    <FarmerApp
      authReady={authReady}
      profileSyncing={profileSyncing}
      firebaseUid={firebaseUid}
      userProfile={userProfile}
      onUserProfileChange={setUserProfile}
      onOpenAdmin={() => switchRoute(true)}
    />
  );
}
