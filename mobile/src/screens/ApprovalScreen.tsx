import React, { useRef, useState } from 'react';
import { SafeAreaView, Text, TouchableOpacity, View } from 'react-native';
import { loadMobileProfile, type MobileUser } from '../services/auth';
import { Type, ui } from '../theme/ui';

export default function ApprovalScreen({ user, onLogout, loggingOut, logoutError }: {
  user: MobileUser; onLogout: () => void; loggingOut: boolean; logoutError: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  return <SafeAreaView style={[ui.screen, { justifyContent: 'center', padding: 24 }]}><View style={[ui.card, { gap: 14, padding: 22 }]}>
    <Text style={{ fontSize: 34 }}>{user.application?.status === 'REJECTED' ? '⚠️' : '⏳'}</Text>
    <Text style={Type.display}>{user.application?.requestedRole === 'COURIER' ? 'Courier' : 'Business'} account approval</Text>
    <Text style={Type.body}>{user.application?.status === 'REJECTED' ? 'Your application was declined. Contact SwiftDrop support.' : 'Your application is awaiting staff approval.'}</Text>
    {user.application?.reviewNote ? <Text style={Type.caption}>Review note: {user.application.reviewNote}</Text> : null}
    {user.application?.requestedRole === 'MERCHANT' ? <Text style={Type.caption}>After approval, use the web portal for your business workspace.</Text> : null}
    {error || logoutError ? <Text accessibilityRole="alert" style={ui.error}>{error || logoutError}</Text> : null}
    <TouchableOpacity disabled={busy || loggingOut} accessibilityRole="button" onPress={async () => {
      if (pending.current) return; pending.current = true; setBusy(true); setError('');
      try { await loadMobileProfile(); } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to check status.'); }
      finally { pending.current = false; setBusy(false); }
    }} style={[ui.primaryButton, busy && ui.disabled]}><Text style={ui.primaryButtonText}>{busy ? 'Checking...' : 'Check status'}</Text></TouchableOpacity>
    <TouchableOpacity disabled={busy || loggingOut} onPress={onLogout} accessibilityRole="button"><Text style={[ui.link, { textAlign: 'center', paddingVertical: 6 }]}>{loggingOut ? 'Signing out...' : 'Sign out'}</Text></TouchableOpacity>
  </View></SafeAreaView>;
}
