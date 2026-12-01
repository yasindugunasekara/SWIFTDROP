import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import ScreenHeader, { BellButton } from '../components/ScreenHeader';
import { bookingCategoryIcon, listCustomerParcels, type CustomerParcel as Order } from '../services/booking-api';
import { Colors } from '../theme/colors';
import { Type, formatStatus, statusTone, ui } from '../theme/ui';

interface Props {
  onTrackOrder: (id: string) => void;
  onNotifications?: () => void;
  onBookNow?: () => void;
}

export default function OrdersScreen({ onTrackOrder, onNotifications, onBookNow }: Props) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true); else setLoading(true);
    try { setOrders(await listCustomerParcels()); setError(''); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to load your orders.'); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.page}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={Colors.primary} />}
    >
      <ScreenHeader
        title="My orders"
        subtitle={orders.length ? `${orders.length} deliveries` : 'Every delivery you have booked'}
        right={<>
          <TouchableOpacity style={ui.iconCircle} onPress={() => void load(true)} accessibilityLabel="Refresh orders"><Text style={styles.refresh}>↻</Text></TouchableOpacity>
          {onNotifications ? <BellButton onPress={onNotifications} /> : null}
        </>}
      />

      {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}

      {loading ? (
        <ActivityIndicator color={Colors.primary} style={{ marginTop: 32 }} />
      ) : !orders.length && !error ? (
        <View style={[ui.card, ui.empty]}>
          <Text style={ui.emptyIcon}>📦</Text>
          <Text style={Type.title}>No orders yet</Text>
          <Text style={Type.caption}>Your bookings will appear here.</Text>
          {onBookNow ? <TouchableOpacity style={[ui.secondaryButton, { marginTop: 8 }]} onPress={onBookNow}><Text style={ui.secondaryButtonText}>Book a delivery</Text></TouchableOpacity> : null}
        </View>
      ) : (
        orders.map(order => {
          const tone = statusTone(order.status);
          return (
            <TouchableOpacity key={order.id} style={ui.card} activeOpacity={0.8} onPress={() => onTrackOrder(order.trackingNumber)} accessibilityLabel={`Track ${order.trackingNumber}`}>
              <View style={ui.row}>
                <View style={styles.iconWrap}><Text style={{ fontSize: 20 }}>{bookingCategoryIcon(order.category)}</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={Type.bodyStrong} numberOfLines={1}>{order.trackingNumber}</Text>
                  <Text style={Type.caption}>{new Date(order.createdAt).toLocaleDateString()}</Text>
                </View>
                <Text style={[styles.badge, { backgroundColor: tone.bg, color: tone.fg }]}>{formatStatus(order.status)}</Text>
              </View>
              <View style={styles.divider} />
              <Text style={Type.micro}>Recipient</Text>
              <Text style={Type.body} numberOfLines={1}>{order.recipientName}</Text>
              <Text style={Type.caption} numberOfLines={2}>{order.dropoffAddress}</Text>
              <View style={[ui.row, { marginTop: 6 }]}>
                <Text style={styles.fee}>{order.currency || 'LKR'} {Number(order.totalFee).toFixed(2)}</Text>
                <Text style={ui.link}>View tracking →</Text>
              </View>
            </TouchableOpacity>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  refresh: { fontSize: 17, color: Colors.textPrimary, fontWeight: '700' },
  iconWrap: { width: 42, height: 42, borderRadius: 14, backgroundColor: Colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  badge: { fontSize: 11, fontWeight: '800', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: 8 },
  fee: { fontSize: 15, fontWeight: '900', color: Colors.textPrimary },
});
