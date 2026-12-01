import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import ScreenHeader, { BellButton } from '../components/ScreenHeader';
import { Type, statusTone, ui } from '../theme/ui';
import { ApiError, mobileApiFetch } from '../services/api';
import { TRACKING_NUMBER_PATTERN } from '../services/booking-api';
import { Colors } from '../theme/colors';

type Snapshot = {
  trackingNumber: string;
  status: string;
  statusLabel: string;
  isFinal?: boolean;
  lastUpdatedAt: string | null;
  events: { status: string; label: string; location: string | null; timestamp: string | null }[];
};

const POLL_MS = 15000;

export default function TrackScreen({ initialTrackingId = '', onNotifications }: { initialTrackingId?: string; onNotifications?: () => void }) {
  const [draft, setDraft] = useState(initialTrackingId);
  const [tracking, setTracking] = useState(initialTrackingId);
  // Bumped on every submit so tracking the same number again retries.
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');

  useEffect(() => { setDraft(initialTrackingId); setTracking(initialTrackingId); }, [initialTrackingId]);

  useEffect(() => {
    if (!tracking) { setData(null); setError(''); return; }
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    setData(null); setError('');
    const load = async () => {
      try {
        const result: Snapshot = await mobileApiFetch(`/tracking/public/${encodeURIComponent(tracking)}`, { signal: controller.signal });
        if (!active) return;
        setData(result); setError('');
        if (!result.isFinal) timer = setTimeout(() => void load(), POLL_MS);
      } catch (failure) {
        if (!active) return;
        const clientError = failure instanceof ApiError && failure.status >= 400 && failure.status < 500;
        setError(clientError ? failure.message : 'Unable to load tracking. Check your connection — retrying shortly.');
        // A wrong or unknown number will not fix itself; only retry transient failures.
        if (!clientError) timer = setTimeout(() => void load(), POLL_MS);
      }
    };
    void load();
    return () => { active = false; controller.abort(); if (timer) clearTimeout(timer); };
  }, [tracking, attempt]);

  const submit = () => {
    const value = draft.trim().toUpperCase();
    if (!TRACKING_NUMBER_PATTERN.test(value)) {
      setTracking(''); setData(null);
      setError('Enter a tracking number like SWIFT-AB12CD34.');
      return;
    }
    setDraft(value);
    setTracking(value);
    setAttempt(previous => previous + 1);
  };

  const tone = data ? statusTone(data.status) : null;

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
      <ScreenHeader title="Track parcel" subtitle="Live status for any SwiftDrop tracking number" right={onNotifications ? <BellButton onPress={onNotifications} /> : null} />
      <View style={ui.card}>
        <Text style={Type.label}>Tracking number</Text>
        <TextInput
          accessibilityLabel="Tracking number"
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={submit}
          returnKeyType="search"
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="SWIFT-AB12CD34"
          placeholderTextColor={Colors.textMuted}
          style={ui.input}
        />
        <TouchableOpacity onPress={submit} style={[ui.primaryButton, { marginTop: 6 }]} accessibilityRole="button">
          <Text style={ui.primaryButtonText}>Track parcel</Text>
        </TouchableOpacity>
      </View>
      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
      {data && tone ? (
        <>
          <View style={[ui.card, s.statusCard]}>
            <Text style={Type.micro}>Current status</Text>
            <Text style={[s.statusText, { color: tone.fg }]}>{data.statusLabel}</Text>
            <Text style={Type.bodyStrong}>{data.trackingNumber}</Text>
            {data.lastUpdatedAt ? <Text style={Type.caption}>Last updated {new Date(data.lastUpdatedAt).toLocaleString()}</Text> : null}
            {!data.isFinal ? <Text style={[ui.chip, { alignSelf: 'flex-start', marginTop: 6 }]}>● Live · refreshes automatically</Text> : null}
          </View>
          <View style={ui.card}>
            <Text style={[Type.section, { marginBottom: 6 }]}>Journey</Text>
            {!data.events.length ? <Text style={Type.caption}>No tracking events yet.</Text> : null}
            {[...data.events].reverse().map((event, i, list) => (
              <View style={s.event} key={`${event.status}-${event.timestamp}-${i}`}>
                <View style={s.rail}>
                  <View style={[s.node, i === 0 && { backgroundColor: Colors.primary, borderColor: Colors.primaryBorder }]} />
                  {i < list.length - 1 ? <View style={s.line} /> : null}
                </View>
                <View style={s.eventBody}>
                  <Text style={[Type.bodyStrong, i !== 0 && { color: Colors.textSubtle }]}>{event.label}</Text>
                  {event.location ? <Text style={Type.caption}>{event.location}</Text> : null}
                  {event.timestamp ? <Text style={Type.caption}>{new Date(event.timestamp).toLocaleString()}</Text> : null}
                </View>
              </View>
            ))}
          </View>
        </>
      ) : tracking && !error ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 24 }} /> : !tracking && !error ? (
        <View style={[ui.card, ui.empty]}>
          <Text style={ui.emptyIcon}>📍</Text>
          <Text style={Type.title}>Where is my parcel?</Text>
          <Text style={[Type.caption, { textAlign: 'center' }]}>Enter a tracking number, or open an order from My orders.</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  statusCard: { borderColor: Colors.primaryBorder },
  statusText: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  event: { flexDirection: 'row', gap: 12 },
  rail: { width: 14, alignItems: 'center' },
  node: { width: 12, height: 12, borderRadius: 6, backgroundColor: Colors.borderDark, borderWidth: 2, borderColor: Colors.border, marginTop: 3 },
  line: { flex: 1, width: 2, backgroundColor: Colors.borderDark, marginVertical: 2 },
  eventBody: { flex: 1, paddingBottom: 16, gap: 2 },
});
