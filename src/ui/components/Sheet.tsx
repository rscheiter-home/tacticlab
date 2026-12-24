import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from '../../state/AppContext';
import { CONTENT_MAX } from '../layout';
import { radius, space } from '../theme';
import { T } from '.';

/** Bottom sheet for menus and summaries. Tapping outside or the back button closes it. */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  testID,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  testID?: string;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.35)' }}
        />
        <View
          testID={testID}
          style={{
            backgroundColor: c.bg,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            maxHeight: '88%',
            width: '100%',
            maxWidth: CONTENT_MAX,
            alignSelf: 'center',
          }}
        >
          <View
            style={{
              alignSelf: 'center',
              width: 36,
              height: 4,
              borderRadius: 2,
              backgroundColor: c.border,
              marginTop: space.sm,
            }}
          />
          <ScrollView
            bounces={false}
            contentContainerStyle={{ padding: space.lg, paddingBottom: Math.max(insets.bottom, space.lg) }}
          >
            {title ? (
              <T variant="heading" style={{ marginBottom: space.md }}>
                {title}
              </T>
            ) : null}
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
