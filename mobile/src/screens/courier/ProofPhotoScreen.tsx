import React, { useRef, useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import ScreenHeader from '../../components/ScreenHeader';
import { mobileApiFetch } from '../../services/api';
import { Colors } from '../../theme/colors';
import { Type, ui } from '../../theme/ui';

export default function ProofPhotoScreen({ parcelId, isFailure = false, onComplete, onCancel }: { parcelId: string; isFailure?: boolean; onComplete: () => void; onCancel: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [uri, setUri] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function capture() {
    try { const photo = await camera.current?.takePictureAsync({ quality: .65 }); if (photo) setUri(photo.uri); }
    catch { setError('Unable to capture photo.'); }
  }

  async function confirm() {
    if (isFailure && !reason.trim()) { setError('Enter the reason for this failed delivery.'); return; }
    if (!isFailure && !uri) { setError('Capture a proof photo first.'); return; }
    setBusy(true); setError('');
    try {
      if (uri) {
        const body = new FormData();
        if (Platform.OS === 'web') body.append('photo', await (await fetch(uri)).blob(), 'proof.jpg');
        else body.append('photo', { uri, name: 'proof.jpg', type: 'image/jpeg' } as unknown as Blob);
        await mobileApiFetch(`/courier/jobs/${parcelId}/proof`, { method: 'POST', body });
      }
      await mobileApiFetch(`/courier/jobs/${parcelId}/${isFailure ? 'fail' : 'status'}`, { method: isFailure ? 'POST' : 'PATCH', body: JSON.stringify(isFailure ? { failureReason: reason } : { status: 'DELIVERED', note: reason }) });
      onComplete();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Delivery was not saved. Check your connection and retry.'); }
    finally { setBusy(false); }
  }

  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.page}>
      <ScreenHeader title={isFailure ? 'Report failed delivery' : 'Delivery proof'} subtitle={isFailure ? 'Add a reason and an optional photo' : 'Capture a doorstep photo to complete'} onBack={busy ? undefined : onCancel} backLabel="Back to deliveries" />
      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
      <View style={ui.card}>
        {uri ? (
          <>
            <Image source={{ uri }} style={styles.camera} />
            <TouchableOpacity style={ui.secondaryButton} onPress={() => setUri('')}><Text style={ui.secondaryButtonText}>Retake photo</Text></TouchableOpacity>
          </>
        ) : permission?.granted ? (
          <>
            <CameraView ref={camera} facing="back" style={styles.camera} />
            <TouchableOpacity style={ui.secondaryButton} onPress={() => void capture()}><Text style={ui.secondaryButtonText}>Capture doorstep photo</Text></TouchableOpacity>
          </>
        ) : (
          <View style={[ui.empty, { paddingVertical: 24 }]}>
            <Text style={ui.emptyIcon}>📷</Text>
            <Text style={Type.caption}>Camera access is needed for proof photos.</Text>
            <TouchableOpacity style={ui.secondaryButton} onPress={() => void requestPermission()}><Text style={ui.secondaryButtonText}>Allow camera access</Text></TouchableOpacity>
          </View>
        )}
      </View>
      <View style={ui.card}>
        <Text style={Type.label}>{isFailure ? 'Failure reason (required)' : 'Delivery note (optional)'}</Text>
        <TextInput accessibilityLabel={isFailure ? 'Failure reason' : 'Delivery note'} placeholder={isFailure ? 'e.g. Recipient not home' : 'e.g. Left with security'} placeholderTextColor={Colors.textMuted} value={reason} maxLength={2000} multiline onChangeText={setReason} style={[ui.input, ui.inputMultiline]} />
      </View>
      <TouchableOpacity disabled={busy} style={[ui.primaryButton, busy && ui.disabled]} onPress={() => void confirm()}>
        <Text style={ui.primaryButtonText}>{busy ? 'Saving…' : 'Confirm delivery record'}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  camera: { height: 300, width: '100%', borderRadius: 14, overflow: 'hidden', backgroundColor: Colors.textPrimary },
});
