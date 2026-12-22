import React from 'react';
import { soundEngine } from '../audio/soundEngine';
import type { ClientSettings } from '../state/settings';

interface AudioQuickButtonsProps {
  settings: ClientSettings;
  onChange: (next: ClientSettings) => void;
}

export const AudioQuickButtons: React.FC<AudioQuickButtonsProps> = ({ settings, onChange }) => {
  const toggleSfx = () => {
    const nextEnabled = !settings.soundEnabled;
    const next: ClientSettings = { ...settings, soundEnabled: nextEnabled };
    onChange(next);
    soundEngine.configure({
      soundEnabled: next.soundEnabled,
      sfxVolume: next.sfxVolume,
      ambientEnabled: next.ambientEnabled,
      ambientVolume: next.ambientVolume,
    });
    if (nextEnabled) {
      soundEngine.unlock();
      soundEngine.play('ui_click');
    }
  };

  const toggleAmbient = () => {
    const nextAmb = !settings.ambientEnabled;
    const next: ClientSettings = { ...settings, ambientEnabled: nextAmb };
    onChange(next);
    soundEngine.configure({
      soundEnabled: next.soundEnabled,
      sfxVolume: next.sfxVolume,
      ambientEnabled: next.ambientEnabled,
      ambientVolume: next.ambientVolume,
    });
    if (nextAmb) {
      soundEngine.unlock();
    }
    if (next.soundEnabled) {
      soundEngine.play('ui_click');
    }
  };

  return (
    <>
      <button
        className={`btn btn-sm ${settings.soundEnabled ? 'btn-audio-on' : 'btn-audio-off'}`}
        title={settings.soundEnabled ? '点击静音所有战斗与交互音效' : '点击开启战斗与交互音效'}
        onClick={toggleSfx}
      >
        {settings.soundEnabled ? '🔊 音效' : '🔇 静音'}
      </button>
      <button
        className={`btn btn-sm ${settings.ambientEnabled ? 'btn-audio-amb' : ''}`}
        title={settings.ambientEnabled ? '点击关闭遗迹暗夜氛围音' : '点击开启遗迹暗夜氛围音'}
        onClick={toggleAmbient}
      >
        {settings.ambientEnabled ? '🎵 氛围:开' : '🎵 氛围'}
      </button>
    </>
  );
};
