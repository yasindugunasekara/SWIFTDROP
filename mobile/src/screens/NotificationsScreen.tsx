import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import ScreenHeader from '../components/ScreenHeader';
import { mobileApiFetch } from '../services/api';
import { Colors } from '../theme/colors';
import { Type, ui } from '../theme/ui';

type Notice = { id: string; title: string; message: string; isRead: boolean; createdAt?: string };
type Preferences = { smsEnabled: boolean; emailEnabled: boolean; pushEnabled: boolean };

const CHANNELS: { key: keyof Preferences; label: string; hint: string }[] = [
  { key: 'smsEnabled', label: 'SMS', hint: 'Delivered to a mock mailbox in this environment' },
  { key: 'emailEnabled', label: 'Email', hint: 'Saved; external delivery is not configured' },
  { key: 'pushEnabled', label: 'Push', hint: 'Saved; external delivery is not configured' },
];

export default function NotificationsScreen({ onBack }: { onBack: () => void }) {
  const [items, setItems] = useState<Notice[]>([]);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [inbox, prefs] = await Promise.all([mobileApiFetch('/notifications?limit=50'), mobileApiFetch('/notifications/preferences')]);
      setItems(inbox.notifications); setPreferences(prefs.preferences); setError('');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to load notifications.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function read(item: Notice) {
    if (item.isRead) return;
    try { await mobileApiFetch(`/notifications/${item.id}/read`, { method: 'PATCH' }); setItems(list => list.map(n => n.id === item.id ? { ...n, isRead: true } : n)); }
    catch { setError('Unable to mark notification as read.'); }
  }
  async function readAll() {
    try { await mobileApiFetch('/notifications/read-all', { method: 'PATCH' }); setItems(list => list.map(n => ({ ...n, isRead: true }))); }
    catch { setError('Unable to mark notifications as read.'); }
  }
  async function change(key: keyof Preferences, value: boolean) {
    setBusy(true);
    try {
      const result = await mobileApiFetch('/notifications/preferences', { method: 'PUT', body: JSON.stringify({ [key]: value }) });
      setPreferences(result.preferences); setError('');
    } catch { setError('Preferences were not saved.'); }
    finally { setBusy(false); }
  }

  const unread = items.filter(n => !n.isRead).length;

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.page}>
      <ScreenHeader
        title="Notifications"
        subtitle={unread ? `${unread} unread` : 'You are all caught up'}
        onBack={onBack}
        right={unread ? <TouchableOpacity style={ui.secondaryButton} onPress={() => void readAll()}><Text style={ui.secondaryButtonText}>Mark all read</Text></TouchableOpacity> : null}
      />

      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}

      {loading ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 32 }} /> : (
        <>
          {!items.length ? (
            <View style={[ui.card, ui.empty]}>
              <Text style={ui.emptyIcon}>🔔</Text>
              <Text style={Type.title}>No notifications yet</Text>
              <Text style={Type.caption}>Delivery updates will show up here.</Text>
            </View>
          ) : items.map(item => (
            <TouchableOpacity key={item.id} activeOpacity={0.8} style={[ui.card, !item.isRead && styles.unreadCard]} onPress={() => void read(item)}>
              <View style={ui.row}>
                <Text style={[Type.bodyStrong, { flex: 1 }]}>{item.title}</Text>
                {!item.isRead ? <View style={styles.dot} /> : null}
              </View>
              <Text style={Type.body}>{item.message}</Text>
              {item.createdAt ? <Text style={Type.caption}>{new Date(item.createdAt).toLocaleString()}</Text> : null}
            </TouchableOpacity>
          ))}

          {preferences ? (
            <View style={ui.card}>
              <Text style={Type.section}>Channel preferences</Text>
              {CHANNELS.map(channel => (
                <View key={channel.key} style={[ui.row, styles.prefRow]}>
                  <View style={{ flex: 1 }}>
                    <Text style={Type.bodyStrong}>{channel.label}</Text>
                    <Text style={Type.caption}>{channel.hint}</Text>
                  </View>
                  <Switch
                    accessibilityLabel={`${channel.label} notifications`}
                    value={preferences[channel.key]}
                    disabled={busy}
                    onValueChange={value => void change(channel.key, value)}
                    trackColor={{ true: Colors.primary, false: Colors.borderDark }}
                    thumbColor="#ffffff"
                    {...({ activeThumbColor: '#ffffff' } as object)}
                  />
                </View>
              ))}
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  unreadCard: { borderColor: '#fed7aa', backgroundColor: '#fffaf5' },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: Colors.primary },
  prefRow: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: Colors.border },
});
