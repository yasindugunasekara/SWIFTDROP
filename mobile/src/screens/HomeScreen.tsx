import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Dimensions,
} from 'react-native';
import { Colors } from '../theme/colors';

const { width } = Dimensions.get('window');
import { mobileApiFetch } from '../services/api';
import {
  BOOKING_CATEGORIES,
  TRACKING_NUMBER_PATTERN,
  bookingCategoryIcon,
  listCustomerParcels,
  type CustomerParcel,
} from '../services/booking-api';

interface Props {
  onBookNow: (category?: string, promoCode?: string) => void;
  onTrackPress: (trackingId?: string) => void;
  onNotifications: () => void;
  onOpenAccount: () => void;
  onViewOrders: () => void;
  userName?: string;
}

const popularServices = [
  {
    id: 's1',
    title: 'Everyday Parcels',
    time: 'Doorstep pickup, live tracking',
    tag: 'Popular',
    category: 'parcels',
    image: require('../../assets/service-express.jpg'),
  },
  {
    id: 's2',
    title: 'Documents',
    time: 'Envelopes and paperwork',
    tag: 'Light',
    category: 'documents',
    image: require('../../assets/service-tracking.jpg'),
  },
  {
    id: 's3',
    title: 'Electronics',
    time: 'Photo proof on delivery',
    tag: 'Safe POD',
    category: 'electronics',
    image: require('../../assets/service-pod.jpg'),
  },
  {
    id: 's4',
    title: 'Heavy Cargo',
    time: 'Bulk boxes up to 100 kg',
    tag: 'Bulk',
    category: 'heavy_cargo',
    image: require('../../assets/service-api.jpg'),
  },
];

function formatStatus(status: string) {
  const text = status.replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.trim().slice(0, 2)).toUpperCase() || '?';
}

export default function HomeScreen({
  onBookNow,
  onTrackPress,
  onNotifications,
  onOpenAccount,
  onViewOrders,
  userName = '',
}: Props) {
  const [selectedCategory, setSelectedCategory] = useState<string>('parcels');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchError, setSearchError] = useState('');
  const [recentOrders, setRecentOrders] = useState<CustomerParcel[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);

  const loadDashboard = useCallback(async (isActive: () => boolean = () => true) => {
    setOrdersLoading(true);
    const [orders, unread] = await Promise.allSettled([
      listCustomerParcels(),
      mobileApiFetch('/notifications/unread-count'),
    ]);
    if (!isActive()) return;
    if (orders.status === 'fulfilled') {
      setRecentOrders(orders.value.slice(0, 3));
      setOrdersError('');
    } else {
      setOrdersError('Unable to load your recent orders.');
    }
    if (unread.status === 'fulfilled') setUnreadCount(Number(unread.value?.unreadCount) || 0);
    setOrdersLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    void loadDashboard(() => active);
    return () => { active = false; };
  }, [loadDashboard]);

  const handleTrackSearch = () => {
    const value = searchQuery.trim().toUpperCase();
    if (!TRACKING_NUMBER_PATTERN.test(value)) {
      setSearchError('Enter a tracking number like SWIFT-AB12CD34.');
      return;
    }
    setSearchError('');
    setSearchQuery('');
    onTrackPress(value);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Top Header Bar */}
        <View style={styles.topHeader}>
          <View>
            <Text style={styles.brandLogo}>
              swiftdrop<Text style={styles.brandDot}>.</Text>
            </Text>
            <Text style={styles.greetingTitle}>{userName ? `Hello, ${userName.split(' ')[0]}` : 'Hello'}</Text>
            <Text style={styles.greetingSubtitle}>
              Ready to dispatch or track your island deliveries today?
            </Text>
          </View>

          <View style={styles.headerRight}>
            <TouchableOpacity
              onPress={onNotifications}
              style={styles.iconCircle}
              activeOpacity={0.7}
              accessibilityLabel={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
            >
              <Text style={{ fontSize: 16 }}>🔔</Text>
              {unreadCount > 0 ? <View style={styles.badgeDot} /> : null}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.avatarCircle}
              activeOpacity={0.7}
              onPress={onOpenAccount}
              accessibilityLabel="Open my profile"
            >
              <Text style={styles.avatarInitials}>{initialsOf(userName)}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Tracking lookup */}
        <View style={styles.searchContainer}>
          <Text style={styles.searchIcon}>🔍</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Track a parcel, e.g. SWIFT-AB12CD34"
            placeholderTextColor="#94a3b8"
            accessibilityLabel="Tracking number"
            autoCapitalize="characters"
            autoCorrect={false}
            returnKeyType="search"
            value={searchQuery}
            onChangeText={value => { setSearchQuery(value); if (searchError) setSearchError(''); }}
            onSubmitEditing={handleTrackSearch}
          />
          <TouchableOpacity style={styles.filterPill} activeOpacity={0.7} onPress={handleTrackSearch} accessibilityLabel="Track parcel">
            <Text style={{ fontSize: 12 }}>➜</Text>
          </TouchableOpacity>
        </View>
        {searchError ? <Text accessibilityRole="alert" style={extra.errorText}>{searchError}</Text> : null}

        {/* Hero Promo Banner */}
        <View style={styles.promoBanner}>
          <View style={styles.promoTextCol}>
            <Text style={styles.promoPreTitle}>Get Discount Voucher</Text>
            <Text style={styles.promoTitle}>20% Off</Text>
            <Text style={styles.promoSubtitle}>
              Use code SWIFT20 on your next booking. Island-wide live tracking with photo proof on delivery.
            </Text>
            <TouchableOpacity
              style={styles.promoButton}
              onPress={() => onBookNow('parcels', 'SWIFT20')}
              activeOpacity={0.85}
            >
              <Text style={styles.promoButtonText}>Claim Voucher →</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.promoImageContainer}>
            <Image
              source={require('../../assets/hero-3d.png')}
              style={styles.promoImage}
              resizeMode="contain"
            />
          </View>
        </View>

        {/* Categories */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Category</Text>
          <TouchableOpacity onPress={() => onBookNow()}>
            <Text style={styles.viewAllText}>Book now &gt;</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.categoriesGrid}>
          {BOOKING_CATEGORIES.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                style={[
                  styles.categoryCard,
                  isSelected && styles.categoryCardActive,
                ]}
                onPress={() => {
                  setSelectedCategory(cat.id);
                  onBookNow(cat.id);
                }}
                activeOpacity={0.75}
              >
                <View
                  style={[
                    styles.categoryIconBadge,
                    isSelected && styles.categoryIconBadgeActive,
                  ]}
                >
                  <Text style={styles.categoryEmoji}>{cat.icon}</Text>
                </View>
                <Text
                  style={[
                    styles.categoryLabel,
                    isSelected && styles.categoryLabelActive,
                  ]}
                  numberOfLines={1}
                >
                  {cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Recent orders (live from the server) */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Orders</Text>
          <TouchableOpacity onPress={onViewOrders}>
            <Text style={styles.viewAllText}>View all &gt;</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.orderMenuContainer}>
          {ordersLoading ? (
            <ActivityIndicator color={Colors.primary} style={extra.stateBox} />
          ) : ordersError ? (
            <View style={extra.stateBox}>
              <Text accessibilityRole="alert" style={extra.errorText}>{ordersError}</Text>
              <TouchableOpacity onPress={() => void loadDashboard()}>
                <Text style={styles.viewAllText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : !recentOrders.length ? (
            <View style={extra.stateBox}>
              <Text style={extra.mutedText}>No deliveries yet.</Text>
              <TouchableOpacity onPress={() => onBookNow()}>
                <Text style={styles.viewAllText}>Book your first delivery</Text>
              </TouchableOpacity>
            </View>
          ) : (
            recentOrders.map((order) => (
              <TouchableOpacity
                key={order.id}
                style={styles.orderMenuItem}
                onPress={() => onTrackPress(order.trackingNumber)}
                activeOpacity={0.8}
                accessibilityLabel={`Track ${order.trackingNumber}`}
              >
                <View style={styles.orderMenuIconWrap}>
                  <Text style={{ fontSize: 22 }}>{bookingCategoryIcon(order.category)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.orderMenuTitle} numberOfLines={1}>{order.trackingNumber}</Text>
                  <Text style={styles.orderMenuEta} numberOfLines={1}>
                    {formatStatus(order.status)} • To {order.recipientName}
                  </Text>
                </View>
                <View style={styles.orderMenuPriceCol}>
                  <Text style={styles.orderMenuPrice}>{order.currency || 'LKR'} {Number(order.totalFee).toFixed(2)}</Text>
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* Services */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Popular Services</Text>
          <TouchableOpacity onPress={() => onBookNow()}>
            <Text style={styles.viewAllText}>Book now &gt;</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontalServicesScroll}
        >
          {popularServices.map((service) => (
            <TouchableOpacity
              key={service.id}
              style={styles.popularServiceCard}
              onPress={() => onBookNow(service.category)}
              activeOpacity={0.85}
            >
              <View style={styles.serviceCardTopRow}>
                <View style={styles.discountBadge}>
                  <Text style={styles.discountBadgeText}>{service.tag}</Text>
                </View>
              </View>

              <Image source={service.image} style={styles.popularServiceImage} resizeMode="contain" />

              <Text style={styles.popularServiceTitle}>{service.title}</Text>
              <Text style={styles.popularServiceTime}>{service.time}</Text>

              <View style={styles.popularServiceBottom}>
                <Text style={styles.popularServicePrice}>Get a quote</Text>
                <View style={styles.popularServiceAddBtn}>
                  <Text style={styles.popularServiceAddPlus}>+</Text>
                </View>
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </ScrollView>
    </View>
  );
}

const extra = StyleSheet.create({
  stateBox: { paddingVertical: 18, alignItems: 'center', gap: 8 },
  errorText: { color: '#b91c1c', fontSize: 12, marginTop: -8, marginBottom: 12, paddingHorizontal: 4 },
  mutedText: { color: '#64748b', fontSize: 13 },
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 32,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  brandLogo: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0f172a',
    letterSpacing: -0.6,
  },
  brandDot: {
    color: Colors.primary,
  },
  greetingTitle: {
    fontSize: 24,
    fontWeight: '900',
    color: '#0f172a',
    marginTop: 4,
    letterSpacing: -0.5,
  },
  greetingSubtitle: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
    maxWidth: 240,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    position: 'relative',
  },
  badgeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
    position: 'absolute',
    top: 6,
    right: 6,
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  avatarInitials: {
    color: '#ffffff',
    fontWeight: '900',
    fontSize: 13,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 2,
  },
  searchIcon: {
    fontSize: 15,
    marginRight: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#0f172a',
    padding: 0,
  },
  filterPill: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#fff7ed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoBanner: {
    backgroundColor: Colors.primaryOrange,
    borderRadius: 24,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
    overflow: 'hidden',
    shadowColor: Colors.primaryOrange,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 5,
  },
  promoTextCol: {
    flex: 1,
    paddingRight: 12,
  },
  promoPreTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#ffffff',
    opacity: 0.95,
  },
  promoTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  promoSubtitle: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.9)',
    lineHeight: 16,
    marginBottom: 14,
  },
  promoButton: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    paddingVertical: 9,
    paddingHorizontal: 16,
    alignSelf: 'flex-start',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  promoButtonText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '900',
  },
  promoImageContainer: {
    width: 100,
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoImage: {
    width: 100,
    height: 100,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0f172a',
    letterSpacing: -0.3,
  },
  viewAllText: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.primary,
  },
  categoriesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
  },
  categoryCard: {
    width: (width > 440 ? 440 : width - 36) / 3 - 8,
    backgroundColor: '#ffffff',
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#f1f5f9',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.02,
    shadowRadius: 4,
    elevation: 1,
  },
  categoryCardActive: {
    borderColor: Colors.primary,
    backgroundColor: '#fff7ed',
  },
  categoryIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#f8fafc',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  categoryIconBadgeActive: {
    backgroundColor: '#ffe8d6',
  },
  categoryEmoji: {
    fontSize: 22,
  },
  categoryLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0f172a',
    textAlign: 'center',
  },
  categoryLabelActive: {
    color: Colors.primary,
  },
  orderMenuContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 12,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 2,
  },
  orderMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#f8fafc',
  },
  orderMenuIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff7ed',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  orderMenuTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0f172a',
  },
  orderMenuEta: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 2,
  },
  orderMenuPriceCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  orderMenuPrice: {
    fontSize: 13,
    fontWeight: '900',
    color: Colors.primary,
  },
  horizontalServicesScroll: {
    gap: 12,
    paddingRight: 10,
  },
  popularServiceCard: {
    width: 170,
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  serviceCardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  discountBadge: {
    backgroundColor: '#fef2f2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fee2e2',
  },
  discountBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    color: Colors.danger,
  },
  popularServiceImage: {
    width: '100%',
    height: 80,
    marginBottom: 10,
  },
  popularServiceTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0f172a',
  },
  popularServiceTime: {
    fontSize: 10,
    color: '#94a3b8',
    marginTop: 2,
    marginBottom: 10,
  },
  popularServiceBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 8,
  },
  popularServicePrice: {
    fontSize: 12,
    fontWeight: '900',
    color: '#0f172a',
  },
  popularServiceAddBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  popularServiceAddPlus: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '900',
    lineHeight: 16,
  },
});
