import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';

import { ENGINE_SOURCE_URL } from '../engine/engineInfo';
import { Button, Card, Divider, Row, Screen, T } from '../ui/components';
import { space } from '../ui/theme';

/** Copyright notice, license text and source link that the GPL requires to accompany Stockfish. */
export default function EngineLicenseScreen() {
  const [text, setText] = useState('');
  useEffect(() => {
    let alive = true;
    (async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const asset = Asset.fromModule(require('../../assets/engine/gpl-3.0.txt'));
      await asset.downloadAsync();
      const t = await new File(asset.localUri!).text();
      if (alive) setText(t);
    })().catch(() => alive && setText('The license text could not be loaded. See gnu.org/licenses/gpl-3.0.'));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <Screen>
      <T variant="title">Stockfish</T>
      <T style={{ marginTop: space.sm }}>
        Analysis uses Stockfish.js 19, unmodified. Copyright 2026 Chess.com, LLC, based on Stockfish by T. Romstad, M.
        Costalba, J. Kiiski, G. Linscott and other contributors. Neural network by Chris Bao.
      </T>
      <T style={{ marginTop: space.sm }}>
        It is free software under the GNU General Public License, version 3, and comes with no warranty.
      </T>
      <Card style={{ marginTop: space.lg, paddingVertical: space.xs }}>
        <Row
          title="Source code"
          subtitle="github.com/nmrugg/stockfish.js, v19.0.2"
          onPress={() => void Linking.openURL(ENGINE_SOURCE_URL)}
        />
        <Divider />
        <Row
          title="Original project"
          subtitle="github.com/official-stockfish/Stockfish"
          onPress={() => void Linking.openURL('https://github.com/official-stockfish/Stockfish')}
        />
      </Card>
      <Button title="Done" variant="secondary" onPress={() => router.back()} style={{ marginTop: space.lg }} />
      <T variant="caption" muted style={{ marginTop: space.lg }}>
        {text}
      </T>
    </Screen>
  );
}
