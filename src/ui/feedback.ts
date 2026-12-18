import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';

/**
 * Sound and haptic feedback. Players are created lazily once and reused.
 * Sounds respect the iOS silent switch (playsInSilentMode: false) and mix
 * with other audio so the app never interrupts the user's music.
 */

export type SoundKey = 'move' | 'capture' | 'success' | 'error';

const SOURCES: Record<SoundKey, number> = {
  move: require('../../assets/sounds/move.wav'),
  capture: require('../../assets/sounds/capture.wav'),
  success: require('../../assets/sounds/success.wav'),
  error: require('../../assets/sounds/error.wav'),
};

let players: Partial<Record<SoundKey, AudioPlayer>> = {};
let configured = false;

async function configure() {
  if (configured) return;
  configured = true;
  try {
    await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
  } catch {
    // Non-fatal: sound simply uses the default session.
  }
}

export function playSound(key: SoundKey, enabled: boolean) {
  if (!enabled) return;
  void configure();
  try {
    const p = (players[key] ??= createAudioPlayer(SOURCES[key]));
    p.seekTo(0);
    p.play();
  } catch {
    // Audio is best-effort; never break solving because of it.
  }
}

export function haptic(kind: 'select' | 'move' | 'success' | 'error', enabled: boolean) {
  if (!enabled) return;
  const run = async () => {
    switch (kind) {
      case 'select':
        return Haptics.selectionAsync();
      case 'move':
        return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      case 'success':
        return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      case 'error':
        return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };
  run().catch(() => undefined);
}

export function releaseSounds() {
  for (const p of Object.values(players)) p?.release();
  players = {};
}
