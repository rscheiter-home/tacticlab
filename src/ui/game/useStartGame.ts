import { router } from 'expo-router';
import { useCallback, useRef } from 'react';
import { Alert } from 'react-native';

import { resign, type Game } from '../../domain/game/game';
import { ActiveRatedGameError, type GamePrefs } from '../../services/games';
import { useApp } from '../../state/AppContext';

/** Starts a game and opens it, on top of a tab (push) or in place of another game or the setup (replace). An unfinished rated game has to be resumed or resigned first. */
export function useStartGame(how: 'push' | 'replace') {
  const { games, bumpData } = useApp();
  const busy = useRef(false);

  return useCallback(
    async (prefs: GamePrefs, rematch?: Game): Promise<void> => {
      if (busy.current) return;
      busy.current = true;
      const open = (id: number) => router[how]({ pathname: '/game', params: { id: String(id) } });
      const begin = async () => {
        const g = rematch ? await games.rematch(rematch) : await games.start(prefs);
        bumpData();
        open(g.id);
      };
      try {
        await begin();
      } catch (e) {
        if (!(e instanceof ActiveRatedGameError)) {
          Alert.alert('The game could not be started', (e as Error).message);
          return;
        }
        Alert.alert(
          'You have an unfinished rated game',
          'Continue it, or resign it to start a new one. Resigning counts as a loss.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Resign it',
              style: 'destructive',
              onPress: () => {
                void (async () => {
                  const old = await games.repo.loadGame(e.gameId);
                  if (old) await games.save(resign(old, old.playerColor, games.now()));
                  await begin();
                })().catch((x: Error) => Alert.alert('The game could not be started', x.message));
              },
            },
            { text: 'Continue it', onPress: () => open(e.gameId) },
          ],
        );
      } finally {
        busy.current = false;
      }
    },
    [games, bumpData, how],
  );
}
