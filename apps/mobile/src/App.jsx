import { Component, useEffect, useRef, useState } from 'react';
import { StatusBar, Style } from '@capacitor/status-bar';
import { App as NativeApp } from '@capacitor/app';
import { Network } from '@capacitor/network';
import { LoginScreen } from './screens/LoginScreen.jsx';
import { HomeScreen } from './screens/HomeScreen.jsx';
import { AttendanceScreen } from './screens/AttendanceScreen.jsx';
import { DailyLogScreen } from './screens/DailyLogScreen.jsx';
import { AutoDetectScreen } from './screens/AutoDetectScreen.jsx';
import { InvoicesScreen } from './screens/InvoicesScreen.jsx';
import { ProjectsScreen } from './screens/ProjectsScreen.jsx';
import { ProjectChatScreen } from './screens/ProjectChatScreen.jsx';
import { CollisionsScreen } from './screens/CollisionsScreen.jsx';
import { CalculatorsScreen } from './screens/CalculatorsScreen.jsx';
import { Vzt3DScreen } from './screens/Vzt3DScreen.jsx';
import { FilesScreen } from './screens/FilesScreen.jsx';
import { ReportsScreen } from './screens/ReportsScreen.jsx';
import { TeamScreen } from './screens/TeamScreen.jsx';
import { SyncScreen } from './screens/SyncScreen.jsx';
import { SettingsScreen } from './screens/SettingsScreen.jsx';
import { ScannerScreen } from './screens/ScannerScreen.jsx';
import { InclinometerScreen } from './screens/InclinometerScreen.jsx';
import { SignatureScreen } from './screens/SignatureScreen.jsx';
import { OfflineMapsScreen } from './screens/OfflineMapsScreen.jsx';
import { WatchScreen } from './screens/WatchScreen.jsx';
import { DiagnosticsScreen } from './screens/DiagnosticsScreen.jsx';
import GeminiAssistant from './components/GeminiAssistant.jsx';
import { TabBar } from './components/TabBar.jsx';
import { store } from './lib/storage.js';
import { api } from './lib/api.js';
import { geofence } from './lib/geofence.js';
import { canAccess, roleLabel } from './lib/rbac.js';

export function App() {
  const [tab, setTab] = useState('home');
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [restoringSession, setRestoringSession] = useState(true);
  const [online, setOnline] = useState(true);
  const tabRef = useRef('home');
  tabRef.current = tab;

  useEffect(() => {
    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    (async () => {
      try {
        const [savedToken, savedUser] = await Promise.all([store.getToken(), store.getUser()]);
        setToken(savedToken);
        setUser(savedUser);
      } finally {
        setRestoringSession(false);
      }
    })();

    const netListener = Network.addListener('networkStatusChange', (s) => setOnline(s.connected));
    Network.getStatus().then((s) => setOnline(s.connected)).catch(() => {});

    // HW tlacitko Zpet na Androidu vrati na Domu misto okamziteho ukonceni appky
    const backListener = NativeApp.addListener('backButton', () => {
      if (tabRef.current !== 'home') {
        setTab('home');
      } else {
        NativeApp.minimizeApp().catch(() => {});
      }
    });

    return () => {
      netListener.then((l) => l.remove()).catch(() => {});
      backListener.then((l) => l.remove()).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!token || !user) return undefined;
    let syncing = false;
    let active = true;

    const syncFromServer = async () => {
      if (!active || syncing || !await api.online()) return;
      syncing = true;
      try {
        await api.request('/api/sync', { token });
        await api.syncQueue();
      } catch (error) {
        console.warn('[sync] Background synchronization failed:', error.message);
      } finally {
        syncing = false;
      }
    };

    syncFromServer();
    const interval = setInterval(syncFromServer, 30000);
    const appStateListener = NativeApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) syncFromServer();
    });
    window.addEventListener('online', syncFromServer);

    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener('online', syncFromServer);
      appStateListener.then((listener) => listener.remove()).catch(() => {});
    };
  }, [token, user?.id]);

  useEffect(() => {
    if (!token || user?.role !== 'MONTER') return undefined;
    let cancelled = false;
    (async () => {
      if (!await store.getGpsAttendanceEnabled()) return;
      let config;
      try {
        const sync = await api.request('/api/sync', { token });
        config = {
          projects: sync?.projects || [],
          assignments: (sync?.assignments || []).filter((item) => String(item.userId) === String(user.id)),
          attendance: sync?.attendance || []
        };
      } catch (error) {
        const saved = await store.getGeofenceConfig();
        if (!saved || String(saved.userId) !== String(user.id)) throw error;
        config = { projects: saved.projects || [], assignments: saved.assignments || [], attendance: [] };
      }
      if (cancelled) return;
      await geofence.start(config.projects, { ...config, user, token });
    })().catch((error) => console.warn('[geofence] Could not restore background attendance:', error.message));
    return () => { cancelled = true; };
  }, [token, user?.id]);

  const navigate = (nextTab) => {
    setTab(canAccess(user, nextTab) ? nextTab : 'home');
  };

  if (restoringSession) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#030712]">
        <div className="flex flex-col items-center gap-3">
          <img src="/brand/zoom-pro-logo.png" alt="Zoom Pro" className="h-24 w-24 rounded-2xl object-contain shadow-xl" />
          <img src="/brand/zoom-pro-wordmark.png" alt="Zoom Pro" className="h-10 w-52 object-contain" />
        </div>
      </main>
    );
  }

  if (!token || !user) {
    return <LoginScreen onLogin={(t, u) => { setToken(t); setUser(u); setTab('home'); }} />;
  }

  const activeTab = canAccess(user, tab) ? tab : 'home';
  const props = {
    token,
    user,
    online,
    goto: navigate,
    onUserUpdated: async (updatedUser) => { setUser(updatedUser); await store.setUser(updatedUser); }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <TopBar user={user} online={online} onHome={() => setTab('home')} />
      <main className="pb-24 px-4 pt-2 max-w-md mx-auto">
        <ScreenBoundary resetKey={activeTab} onReset={() => setTab('home')}>
          {activeTab === 'home' && <HomeScreen {...props} />}
          {activeTab === 'attendance' && <AttendanceScreen {...props} />}
          {activeTab === 'log' && <DailyLogScreen {...props} />}
          {activeTab === 'detect' && <AutoDetectScreen {...props} />}
          {activeTab === 'invoices' && <InvoicesScreen {...props} />}
          {activeTab === 'projects' && <ProjectsScreen {...props} />}
          {activeTab === 'chat' && <ProjectChatScreen {...props} />}
          {activeTab === 'collisions' && <CollisionsScreen {...props} />}
          {activeTab === 'calculators' && <CalculatorsScreen {...props} />}
          {activeTab === 'files' && <FilesScreen {...props} />}
          {activeTab === 'vzt3d' && <Vzt3DScreen {...props} />}
          {activeTab === 'reports' && <ReportsScreen {...props} />}
          {activeTab === 'team' && <TeamScreen {...props} />}
          {activeTab === 'scanner' && <ScannerScreen {...props} />}
          {activeTab === 'inclinometer' && <InclinometerScreen {...props} />}
          {activeTab === 'signature' && <SignatureScreen {...props} />}
          {activeTab === 'maps' && <OfflineMapsScreen {...props} />}
          {activeTab === 'watch' && <WatchScreen {...props} />}
          {activeTab === 'diag' && <DiagnosticsScreen {...props} />}
          {activeTab === 'sync' && <SyncScreen {...props} />}
          {activeTab === 'settings' && (
            <SettingsScreen
              {...props}
              onLogout={async () => {
                try {
                  if (await geofence.isRunning().catch(() => false)) {
                    await geofence.stop().catch(() => {});
                  }
                } catch {}
                await store.clearSession().catch(() => {});
                setToken(null);
                setUser(null);
                setTab('home');
              }}
            />
          )}
        </ScreenBoundary>
      </main>
      <TabBar active={activeTab} onChange={navigate} user={user} />
      <GeminiAssistant />
    </div>
  );
}

class ScreenBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidUpdate(prevProps) { if (prevProps.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  render() {
    if (this.state.error) {
      return (
        <div className="card border-rose-500/40 bg-rose-950/30 space-y-3 mt-4">
          <p className="text-sm font-black text-rose-200">Obrazovka narazila na chybu</p>
          <p className="text-xs text-rose-300/90 break-words">{this.state.error.message || 'Neočekávaná chyba.'}</p>
          <button type="button" onClick={() => { this.setState({ error: null }); this.props.onReset?.(); }} className="btn-primary text-xs">
            Zpět na úvod
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function TopBar({ user, online, onHome }) {
  const displayName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.email;
  return (
    <header className="sticky top-0 z-20 border-b border-white/10 bg-[#030712]/95 backdrop-blur">
      <div className="max-w-md mx-auto flex items-center justify-between gap-2 px-3 py-2">
        <button type="button" onClick={onHome} className="flex items-center gap-2.5 min-w-0 text-left active:opacity-80">
          <img
            src="/brand/zoom-pro-logo.png"
            alt="Zoom Pro"
            className="h-10 w-10 shrink-0 rounded-xl border border-cyan-500/30 bg-[#030712] object-contain shadow"
          />
          <div className="leading-none">
            <p className="text-sm font-black tracking-tight text-white">ZOOM <span className="text-cyan-400">PRO</span></p>
            <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mt-0.5">{roleLabel(user)}</p>
          </div>
        </button>
        <div className="min-w-0 text-right">
          <p className="truncate text-xs font-black text-white">{displayName}</p>
          {(user?.firstName || user?.lastName) && <p className="truncate text-[10px] text-slate-500">{user.email}</p>}
        </div>
        <span title={online ? 'Online' : 'Offline'} className={`h-2.5 w-2.5 shrink-0 rounded-full ${online ? 'bg-emerald-400' : 'bg-rose-400'}`} />
      </div>
    </header>
  );
}
