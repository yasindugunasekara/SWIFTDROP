import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import ScreenHeader, { BellButton } from '../../components/ScreenHeader';
import { mobileApiFetch } from '../../services/api';
import { Colors } from '../../theme/colors';
import { Type, formatStatus, statusTone, ui } from '../../theme/ui';
import ProofPhotoScreen from './ProofPhotoScreen';

type Job = { id: string; trackingNumber: string; recipientName: string; deliveryAddress: string; status: string; latestProof?: { photoUrl: string } };
const next: Record<string, string> = { ASSIGNED: 'PICKED_UP', PICKED_UP: 'IN_TRANSIT', IN_TRANSIT: 'OUT_FOR_DELIVERY', OUT_FOR_DELIVERY: 'DELIVERED', FAILED: 'OUT_FOR_DELIVERY' };

export default function TaskListScreen({ onNotifications }: { navigation?: unknown; onNotifications?: () => void }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [proof, setProof] = useState<{ job: Job; failure: boolean } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try { const result = await mobileApiFetch('/courier/jobs'); setJobs(result.assignedJobs); setError(''); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to load assigned deliveries.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function update(job: Job) {
    if (next[job.status] === 'DELIVERED') { setProof({ job, failure: false }); return; }
    setBusy(true);
    try { await mobileApiFetch(`/courier/jobs/${job.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next[job.status], note: notes[job.id] }) }); await load(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Delivery was not updated. Please retry.'); }
    finally { setBusy(false); }
  }

  if (proof) return <ProofPhotoScreen parcelId={proof.job.id} isFailure={proof.failure} onCancel={() => setProof(null)} onComplete={() => { setProof(null); void load(); }} />;

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.page}>
      <ScreenHeader
        title="Today’s deliveries"
        subtitle={jobs.length ? `${jobs.length} assigned` : 'Your assigned jobs'}
        right={<>
          <TouchableOpacity style={ui.iconCircle} onPress={() => void load()} accessibilityLabel="Refresh deliveries"><Text style={styles.refresh}>↻</Text></TouchableOpacity>
          {onNotifications ? <BellButton onPress={onNotifications} /> : null}
        </>}
      />
      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
      {loading ? <ActivityIndicator color={Colors.primary} style={{ marginTop: 32 }} /> : !jobs.length ? (
        <View style={[ui.card, ui.empty]}>
          <Text style={ui.emptyIcon}>🧭</Text>
          <Text style={Type.title}>No assigned deliveries today</Text>
          <Text style={Type.caption}>New jobs from dispatch will appear here.</Text>
        </View>
      ) : jobs.map(job => {
        const tone = statusTone(job.status);
        return (
          <View style={ui.card} key={job.id}>
            <View style={ui.row}>
              <Text style={[Type.bodyStrong, { flex: 1 }]} numberOfLines={1}>{job.trackingNumber}</Text>
              <Text style={[styles.badge, { backgroundColor: tone.bg, color: tone.fg }]}>{formatStatus(job.status)}</Text>
            </View>
            <Text style={Type.micro}>Recipient</Text>
            <Text style={Type.body}>{job.recipientName}</Text>
            <Text style={Type.caption}>{job.deliveryAddress}</Text>
            {next[job.status] ? (
              <View style={{ gap: 8, marginTop: 6 }}>
                <TextInput accessibilityLabel="Delivery note" placeholder="Delivery note (optional)" placeholderTextColor={Colors.textMuted} value={notes[job.id] || ''} maxLength={2000} onChangeText={value => setNotes({ ...notes, [job.id]: value })} style={ui.input} />
                <TouchableOpacity disabled={busy} style={[ui.primaryButton, busy && ui.disabled]} onPress={() => void update(job)}>
                  <Text style={ui.primaryButtonText}>Mark {formatStatus(next[job.status]).toLowerCase()}</Text>
                </TouchableOpacity>
                {['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'].includes(job.status) ? (
                  <TouchableOpacity disabled={busy} style={styles.failButton} onPress={() => setProof({ job, failure: true })}>
                    <Text style={styles.failText}>Report failed delivery</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  refresh: { fontSize: 17, color: Colors.textPrimary, fontWeight: '700' },
  badge: { fontSize: 11, fontWeight: '800', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  failButton: { backgroundColor: Colors.dangerLight, borderRadius: 14, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: '#fecaca' },
  failText: { color: Colors.danger, fontSize: 13, fontWeight: '800' },
});
