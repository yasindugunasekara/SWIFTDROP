import React, { useRef, useState } from 'react';
import { updateMobileProfile, requestMobilePasswordReset } from '../services/auth';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
} from 'react-native';
import { Colors } from '../theme/colors';
import { Type, ui } from '../theme/ui';
import ScreenHeader from '../components/ScreenHeader';

interface Props {
  userName: string;
  userEmail: string;
  userPhone: string | null;
  userRole: 'customer' | 'courier';
  loggingOut: boolean;
  logoutError: string;
  onLogout: () => void;
  onNavigateOrders: () => void;
}

export default function AccountScreen({ userName, userEmail, userPhone, userRole, loggingOut, logoutError, onLogout, onNavigateOrders }: Props) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(userName);
  const [phone, setPhone] = useState(userPhone || '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const pending = useRef(false);
  async function perform(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(''); setMessage('');
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Please retry.'); }
    finally { pending.current = false; setBusy(false); }
  }
  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <ScreenHeader title="My profile" subtitle="Your account details and settings" />

        {/* User Card */}
        <View style={styles.userCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{userName.split(' ').map((n) => n[0]).join('')}</Text>
          </View>
          <View style={styles.userInfo}>
            <Text style={styles.userName}>{userName}</Text>
            <Text style={styles.userEmail}>
              {userEmail}
            </Text>
            <Text style={styles.userEmail}>{userPhone || 'Phone not provided'}</Text>
            <View style={styles.roleTag}>
              <Text style={styles.roleTagText}>
                {userRole === 'courier' ? 'Courier' : 'Customer'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.menuContainer}>
          <MenuRow icon={userRole === 'courier' ? '🧭' : '📦'} label={userRole === 'courier' ? 'My tasks' : 'My orders'} disabled={busy || loggingOut} onPress={onNavigateOrders} />
          <MenuRow icon="✏️" label="Edit profile" disabled={busy || loggingOut} onPress={() => { setName(userName); setPhone(userPhone || ''); setMessage(''); setError(''); setEditing(true); }} />
          <MenuRow icon="🔑" label={busy && !editing ? 'Please wait...' : 'Send password reset email'} last disabled={busy || loggingOut} onPress={() => void perform(async () => { setMessage(await requestMobilePasswordReset(userEmail)); })} />
        </View>
        {editing && <View style={[ui.card, { gap: 10, marginBottom: 20 }]}>
          <Text style={Type.section}>Edit profile</Text>
          <Text style={Type.label}>Full name</Text>
          <TextInput accessibilityLabel="Full name" value={name} onChangeText={setName} editable={!busy && !loggingOut} maxLength={150} style={ui.input} />
          <Text style={Type.label}>Phone number</Text>
          <TextInput accessibilityLabel="Phone number" value={phone} onChangeText={setPhone} editable={!busy && !loggingOut} maxLength={30} keyboardType="phone-pad" style={ui.input} />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
            <TouchableOpacity accessibilityRole="button" disabled={busy} style={[ui.secondaryButton, { flex: 1 }]} onPress={() => setEditing(false)}><Text style={ui.secondaryButtonText}>Cancel</Text></TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" disabled={busy || loggingOut} style={[ui.primaryButton, { flex: 1, minHeight: 44 }, busy && ui.disabled]} onPress={() => void perform(async () => {
              if (name.trim().length < 2) throw new Error('Enter a name with at least 2 characters.');
              await updateMobileProfile(name, phone); setEditing(false); setMessage('Profile saved.');
            })}><Text style={[ui.primaryButtonText, { fontSize: 14 }]}>{busy ? 'Saving...' : 'Save profile'}</Text></TouchableOpacity>
          </View>
        </View>}
        {message ? <Text accessibilityLiveRegion="polite" style={[ui.success, { marginBottom: 16 }]}>{message}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={[ui.error, { marginBottom: 16 }]}>{error}</Text> : null}

        {/* Logout Button */}
        <TouchableOpacity
          style={styles.logoutButton}
          onPress={onLogout}
          disabled={loggingOut || busy}
          activeOpacity={0.8}
        >
          <Text style={styles.logoutButtonText}>{loggingOut ? 'Logging out...' : 'Log Out'}</Text>
        </TouchableOpacity>
        {logoutError ? <Text accessibilityRole="alert" style={[ui.error, { marginTop: 12 }]}>{logoutError}</Text> : null}

      </ScrollView>
    </View>
  );
}

function MenuRow({ icon, label, onPress, disabled, last }: { icon: string; label: string; onPress: () => void; disabled?: boolean; last?: boolean }) {
  return (
    <TouchableOpacity accessibilityRole="button" style={[styles.menuItem, last && { borderBottomWidth: 0 }]} disabled={disabled} onPress={onPress} activeOpacity={0.7}>
      <View style={styles.menuItemLeft}>
        <View style={styles.menuIconWrap}><Text style={{ fontSize: 16 }}>{icon}</Text></View>
        <Text style={styles.menuItemLabel}>{label}</Text>
      </View>
      <Text style={styles.menuChevron}>›</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 28,
  },
  header: {
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: '#0f172a',
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: '#f1f5f9',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
    marginBottom: 18,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#ffedd5',
  },
  avatarText: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '900',
  },
  userInfo: {
    marginLeft: 14,
    flex: 1,
  },
  userName: {
    fontSize: 17,
    fontWeight: '900',
    color: '#0f172a',
  },
  userEmail: {
    fontSize: 12,
    color: '#94a3b8',
    marginTop: 1,
  },
  roleTag: {
    backgroundColor: '#fff7ed',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    alignSelf: 'flex-start',
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#fed7aa',
  },
  roleTagText: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.primary,
  },
  menuContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#f1f5f9',
    overflow: 'hidden',
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.02,
    shadowRadius: 6,
    elevation: 1,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f8fafc',
  },
  menuItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  menuIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#f8fafc',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuItemLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1e293b',
  },
  menuChevron: {
    fontSize: 14,
    color: '#cbd5e1',
    fontWeight: '800',
  },
  logoutButton: {
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: 'center',
  },
  logoutButtonText: {
    color: '#ef4444',
    fontSize: 14,
    fontWeight: '800',
  },
});
