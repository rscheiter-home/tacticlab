import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { MAX_PGN_CHARS, PgnError, type PgnImport } from '../domain/game/pgn';
import type { Color } from '../domain/puzzle';
import { useApp } from '../state/AppContext';
import { Button, Card, Screen, SectionTitle, Segmented, T } from '../ui/components';
import { radius, space } from '../ui/theme';

export default function ImportGameScreen() {
  const { games, colors: c, bumpData } = useApp();
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<PgnImport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [side, setSide] = useState<Color | 'none'>('none');
  const [busy, setBusy] = useState(false);

  const read = (pgn: string) => {
    setError(null);
    setPreview(null);
    try {
      setPreview(games.previewPgn(pgn));
    } catch (e) {
      setError(e instanceof PgnError ? e.message : 'This text could not be read as a chess game.');
    }
  };

  const pick = async () => {
    try {
      // PGN has no system-wide file type, so every file can be chosen.
      const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (res.canceled || !res.assets[0]) return;
      if ((res.assets[0].size ?? 0) > MAX_PGN_CHARS) throw new PgnError('This file is too large (over 2 MB).');
      const content = await new File(res.assets[0].uri).text();
      setText(content.length > 20_000 ? '' : content);
      read(content);
    } catch (e) {
      setPreview(null);
      setError(e instanceof PgnError ? e.message : 'This file could not be read.');
    }
  };

  const save = async () => {
    if (!preview || busy) return;
    setBusy(true);
    try {
      const ids = await games.importGames(preview.games, side === 'none' ? null : side);
      bumpData();
      if (ids.length === 1) router.replace({ pathname: '/game-review', params: { id: String(ids[0]), analyze: '1' } });
      else router.replace('/games');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const g = preview?.games[0];
  return (
    <Screen sheet>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T variant="title">Import a game</T>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
          <Text style={{ fontSize: 22, color: c.text }}>✕</Text>
        </Pressable>
      </View>
      <T muted style={{ marginTop: space.xs }}>
        Paste a game as PGN, the text format chess sites and apps export, or choose a .pgn file. Imported games never
        change your rating.
      </T>
      <TextInput
        value={text}
        onChangeText={(t) => {
          setText(t);
          setPreview(null);
          setError(null);
        }}
        multiline
        autoCorrect={false}
        autoCapitalize="none"
        placeholder="1. e4 e5 2. Nf3 Nc6 …"
        placeholderTextColor={c.textMuted}
        accessibilityLabel="PGN text"
        testID="pgn-text"
        style={{
          marginTop: space.lg,
          height: 160,
          padding: space.md,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.surface,
          color: c.text,
          fontSize: 15,
          textAlignVertical: 'top',
        }}
      />
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
        <Button title="Choose a file" variant="secondary" style={{ flex: 1 }} onPress={() => void pick()} />
        <Button
          title="Read game"
          variant={preview ? 'secondary' : 'primary'}
          style={{ flex: 1 }}
          onPress={() => read(text)}
          disabled={!text.trim()}
          testID="read-pgn"
        />
      </View>
      {error && (
        <T color={c.danger} style={{ marginTop: space.md }} testID="pgn-error">
          {error}
        </T>
      )}
      {preview && g && (
        <>
          <Card style={{ marginTop: space.lg }} testID="pgn-preview">
            <T variant="bodyStrong">
              {preview.games.length === 1
                ? `${g.headers.White ?? 'White'} vs ${g.headers.Black ?? 'Black'}`
                : `${preview.games.length} games found`}
            </T>
            <T variant="caption" muted style={{ marginTop: 2 }}>
              {preview.games.length === 1
                ? `${Math.ceil(g.moves.length / 2)} moves${g.headers.Date ? ` · ${g.headers.Date}` : ''}`
                : 'They will be added to your game history.'}
            </T>
            {preview.errors.slice(0, 5).map((e) => (
              <T key={e} variant="caption" color={c.warning} style={{ marginTop: 4 }}>
                {e}
              </T>
            ))}
          </Card>
          <SectionTitle>Which side do you want to review?</SectionTitle>
          <Segmented<Color | 'none'>
            options={[
              { value: 'w', label: 'White' },
              { value: 'b', label: 'Black' },
              { value: 'none', label: 'No side' },
            ]}
            value={side}
            onChange={setSide}
            testID="import-side"
          />
          <Button
            title={preview.games.length === 1 ? 'Import and analyze' : `Import ${preview.games.length} games`}
            onPress={() => void save()}
            loading={busy}
            style={{ marginTop: space.xl }}
            testID="confirm-import"
          />
        </>
      )}
    </Screen>
  );
}
