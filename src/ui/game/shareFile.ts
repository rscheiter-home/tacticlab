import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';

/** Writes a PGN file to the cache and opens the system share sheet. */
export async function sharePgn(text: string, name: string): Promise<void> {
  try {
    const file = new File(Paths.cache, `${name}.pgn`);
    if (file.exists) file.delete();
    file.create();
    await file.write(text);
    if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
    // No UTI: naming plain text makes iOS append .txt to the file name.
    await Sharing.shareAsync(file.uri, { mimeType: 'application/x-chess-pgn', dialogTitle: 'Export game' });
  } catch (e) {
    Alert.alert('Export failed', (e as Error).message);
  }
}
