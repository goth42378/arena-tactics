import React, { useEffect, useState } from 'react';
import type { MatchReplayFile } from '@arena/replay';
import { ClientSettings, loadSettings, saveSettings } from './state/settings';
import { CodexModal } from './ui/CodexModal';
import { SettingsModal } from './ui/SettingsModal';
import { ArenaSpectatorView } from './views/ArenaSpectatorView';
import { GameView } from './views/GameView';
import { AppRoute, MainMenu } from './views/MainMenu';
import { ReplayView } from './views/ReplayView';
import { SandboxView } from './views/SandboxView';

function readInitialRoute(): AppRoute {
  const mode = new URLSearchParams(window.location.search).get('mode');
  if (mode === 'solo' || mode === 'arena' || mode === 'sandbox' || mode === 'replay') {
    return mode;
  }
  return 'menu';
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(readInitialRoute);
  const [settings, setSettings] = useState<ClientSettings>(() => loadSettings());
  const [showCodex, setShowCodex] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [pendingReplay, setPendingReplay] = useState<MatchReplayFile | null>(null);

  const updateSettings = (next: ClientSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        setShowCodex(false);
        setShowSettings(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openReplay = (rep: MatchReplayFile) => {
    setPendingReplay(rep);
    setRoute('replay');
  };

  return (
    <>
      {route === 'menu' && (
        <MainMenu
          onNavigate={(r) => setRoute(r)}
          onOpenCodex={() => setShowCodex(true)}
          onOpenSettings={() => setShowSettings(true)}
        />
      )}
      {route === 'solo' && (
        <GameView
          settings={settings}
          onOpenSettings={() => setShowSettings(true)}
          onOpenCodex={() => setShowCodex(true)}
          onExitMenu={() => setRoute('menu')}
          onOpenReplay={openReplay}
        />
      )}
      {route === 'arena' && (
        <ArenaSpectatorView
          settings={settings}
          onExitMenu={() => setRoute('menu')}
          onOpenReplay={openReplay}
        />
      )}
      {route === 'sandbox' && (
        <SandboxView settings={settings} onExitMenu={() => setRoute('menu')} />
      )}
      {route === 'replay' && (
        <ReplayView
          settings={settings}
          initialReplay={pendingReplay}
          onExitMenu={() => {
            setPendingReplay(null);
            setRoute('menu');
          }}
        />
      )}

      {showCodex && <CodexModal onClose={() => setShowCodex(false)} />}
      {showSettings && (
        <SettingsModal
          settings={settings}
          onChange={updateSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </>
  );
};
