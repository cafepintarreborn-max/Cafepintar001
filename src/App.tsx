import { useCallback, useEffect, useState } from 'react';
import {
  fetchAuthStatus,
  logoutSession,
  setSessionToken,
  type AppUser,
} from './lib/appAuth';
import { LoginView } from './components/LoginView';
import { FirstLoginPasswordView } from './components/FirstLoginPasswordView';
import { DashboardLayout } from './components/DashboardLayout';
import { SelfUpdateView } from './components/SelfUpdateView';

export default function App() {
  const urlParams =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search)
      : null;
  const selfUpdateKey = urlParams?.get('update')?.trim() || '';
  const tabParam = urlParams?.get('tab')?.toLowerCase() || '';
  const isDirectoryOnly = tabParam === 'direktori';
  const isWaUpdateOnly =
    tabParam === 'wa-update' || tabParam === 'wa' || tabParam === 'whatsapp';
  const sharedSheetId = urlParams?.get('sheet')?.trim() || undefined;

  const [checkingStatus, setCheckingStatus] = useState(true);
  const [adminSetupRequired, setAdminSetupRequired] = useState(false);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const loadAuthStatus = useCallback(async () => {
    setCheckingStatus(true);
    try {
      const status = await fetchAuthStatus();
      setAdminSetupRequired(status.adminSetupRequired);
    } catch {
      setAdminSetupRequired(false);
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    if (selfUpdateKey) return;
    void loadAuthStatus();
  }, [selfUpdateKey, loadAuthStatus]);

  const handleAuthenticated = useCallback((user: AppUser) => {
    setAppUser(user);
    setAdminSetupRequired(false);
    setAuthNotice(null);
  }, []);

  const handleSessionExpired = useCallback(
    (notice?: string) => {
      setSessionToken(null);
      setAppUser(null);
      setAuthNotice(
        notice || 'Sesi Anda telah berakhir. Silakan login kembali.'
      );
      void loadAuthStatus();
    },
    [loadAuthStatus]
  );

  const handleLogout = useCallback(async () => {
    await logoutSession();
    setAppUser(null);
    setAuthNotice(null);
    void loadAuthStatus();
  }, [loadAuthStatus]);

  if (selfUpdateKey) {
    return (
      <SelfUpdateView
        memberKey={selfUpdateKey}
        spreadsheetId={urlParams?.get('sheet') || undefined}
        bridgeId={urlParams?.get('g') || undefined}
        requestedFieldsParam={urlParams?.get('fields') || undefined}
        initialNia={urlParams?.get('nia') || ''}
        initialNama={urlParams?.get('nama') || ''}
        initialKel={urlParams?.get('kel') || ''}
        initialKec={urlParams?.get('kec') || ''}
      />
    );
  }

  if (checkingStatus) {
    return (
      <div className="min-h-screen bg-[#F6F7F8] dark:bg-[#0D1117] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-7 h-7 border-2 border-[#0F4C45] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Menyiapkan Cafepintar...
          </p>
        </div>
      </div>
    );
  }

  if (!appUser) {
    return (
      <LoginView
        adminSetupRequired={adminSetupRequired}
        directoryOnly={isDirectoryOnly}
        waUpdateOnly={isWaUpdateOnly}
        notice={authNotice}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  if (appUser.mustChangePassword) {
    return (
      <FirstLoginPasswordView
        user={appUser}
        onComplete={(updatedUser) => setAppUser(updatedUser)}
        onLogout={() => void handleLogout()}
      />
    );
  }

  return (
    <DashboardLayout
      appUser={appUser}
      onSessionExpired={handleSessionExpired}
      onLogout={() => void handleLogout()}
      directoryOnly={isDirectoryOnly}
      waUpdateOnly={isWaUpdateOnly}
      initialSpreadsheetId={sharedSheetId}
    />
  );
}
