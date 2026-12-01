import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Colors } from '../theme/colors';
import { Type, ui } from '../theme/ui';

interface Props {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backLabel?: string;
  right?: React.ReactNode;
}

/** Shared page header so every tab uses the same brand line, title size and spacing. */
export default function ScreenHeader({ title, subtitle, onBack, backLabel = 'Back', right }: Props) {
  return (
    <View style={styles.wrap}>
      <View style={styles.topRow}>
        {onBack ? (
          <TouchableOpacity style={ui.iconCircle} onPress={onBack} accessibilityRole="button" accessibilityLabel={backLabel}>
            <Text style={styles.backArrow}>←</Text>
          </TouchableOpacity>
        ) : (
          <Text style={styles.brand}>swiftdrop<Text style={{ color: Colors.primary }}>.</Text></Text>
        )}
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
      <Text style={Type.display}>{title}</Text>
      {subtitle ? <Text style={[Type.caption, { marginTop: 2 }]}>{subtitle}</Text> : null}
    </View>
  );
}

export function BellButton({ onPress, unread = 0 }: { onPress: () => void; unread?: number }) {
  return (
    <TouchableOpacity style={ui.iconCircle} onPress={onPress} accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
      <Text style={{ fontSize: 16 }}>🔔</Text>
      {unread > 0 ? <View style={styles.dot} /> : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 4 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 38, marginBottom: 10 },
  brand: { fontSize: 22, fontWeight: '900', color: Colors.textPrimary, letterSpacing: -0.6 },
  backArrow: { fontSize: 18, color: Colors.textPrimary, fontWeight: '700' },
  right: { flexDirection: 'row', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.primary, position: 'absolute', top: 6, right: 6, borderWidth: 1.5, borderColor: '#ffffff' },
});
