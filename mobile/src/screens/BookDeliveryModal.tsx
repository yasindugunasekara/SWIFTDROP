import React, { useEffect, useState } from 'react';
import { BackHandler, ScrollView, Text, TouchableOpacity, TextInput, StyleSheet, View, KeyboardAvoidingView, Platform } from 'react-native';
import ScreenHeader from '../components/ScreenHeader';
import { Type, ui } from '../theme/ui';
import { getBookingQuote, createParcelBooking, bookingCategoryLabel, type FeeQuoteResponse } from '../services/booking-api';
import { getMobileUser } from '../services/auth';
import { Colors } from '../theme/colors';

interface Props {
  visible: boolean;
  onClose: () => void;
  onBookingComplete: (id: string) => void;
  initialCategory?: string;
  initialPromoCode?: string;
}

type FieldKey =
  | 'senderName' | 'senderPhone' | 'pickupAddress'
  | 'recipientName' | 'recipientPhone' | 'dropoffAddress'
  | 'weightKg' | 'lengthCm' | 'widthCm' | 'heightCm' | 'specialInstructions';

const FIELDS: { key: FieldKey; label: string; numeric?: boolean; multiline?: boolean; phone?: boolean }[] = [
  { key: 'senderName', label: 'Sender name' },
  { key: 'senderPhone', label: 'Sender phone', phone: true },
  { key: 'pickupAddress', label: 'Pickup address', multiline: true },
  { key: 'recipientName', label: 'Recipient name' },
  { key: 'recipientPhone', label: 'Recipient phone', phone: true },
  { key: 'dropoffAddress', label: 'Delivery address', multiline: true },
  { key: 'weightKg', label: 'Weight (kg)', numeric: true },
  { key: 'lengthCm', label: 'Length (cm)', numeric: true },
  { key: 'widthCm', label: 'Width (cm)', numeric: true },
  { key: 'heightCm', label: 'Height (cm)', numeric: true },
  { key: 'specialInstructions', label: 'Special instructions (optional)', multiline: true },
];

const EMPTY_FORM: Record<FieldKey, string> = {
  senderName: '', senderPhone: '', pickupAddress: '', recipientName: '', recipientPhone: '', dropoffAddress: '',
  weightKg: '1', lengthCm: '20', widthCm: '15', heightCm: '10', specialInstructions: '',
};

/** Mirrors the server's booking schema so customers get a specific message before submitting. */
export function validateBookingForm(form: Record<FieldKey, string>): string {
  if (form.senderName.trim().length < 2) return 'Enter the sender name (at least 2 characters).';
  if (form.senderPhone.trim().length < 5) return 'Enter a valid sender phone number.';
  if (form.pickupAddress.trim().length < 3) return 'Enter the pickup address.';
  if (form.recipientName.trim().length < 2) return 'Enter the recipient name (at least 2 characters).';
  if (form.recipientPhone.trim().length < 5) return 'Enter a valid recipient phone number.';
  if (form.dropoffAddress.trim().length < 3) return 'Enter the delivery address.';
  const weight = Number(form.weightKg);
  if (!Number.isFinite(weight) || weight <= 0 || weight > 100) return 'Weight must be between 0 and 100 kg.';
  for (const key of ['lengthCm', 'widthCm', 'heightCm'] as const) {
    const value = Number(form[key]);
    if (!Number.isFinite(value) || value <= 0 || value > 500) return 'Each dimension must be between 0 and 500 cm.';
  }
  return '';
}

export default function BookDeliveryModal({ visible, onClose, onBookingComplete, initialCategory = 'parcels', initialPromoCode = '' }: Props) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [quote, setQuote] = useState<FeeQuoteResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const category = bookingCategoryLabel(initialCategory);

  useEffect(() => {
    if (!visible) return;
    const user = getMobileUser();
    setForm({ ...EMPTY_FORM, senderName: user?.fullName || '', senderPhone: user?.phone || '' });
    setQuote(null);
    setError('');
  }, [visible]);

  const payload = () => ({
    senderName: form.senderName.trim(),
    senderPhone: form.senderPhone.trim(),
    pickupAddress: form.pickupAddress.trim(),
    recipientName: form.recipientName.trim(),
    recipientPhone: form.recipientPhone.trim(),
    dropoffAddress: form.dropoffAddress.trim(),
    specialInstructions: form.specialInstructions.trim(),
    weightKg: Number(form.weightKg),
    lengthCm: Number(form.lengthCm),
    widthCm: Number(form.widthCm),
    heightCm: Number(form.heightCm),
    category,
    ...(initialPromoCode ? { promoCode: initialPromoCode } : {}),
    paymentMethod: 'cod' as const,
  });

  async function estimate() {
    const problem = validateBookingForm(form);
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    try { setQuote(await getBookingQuote(payload())); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to calculate a fee. Please retry.'); }
    finally { setBusy(false); }
  }

  async function confirm() {
    if (!quote) return;
    setBusy(true); setError('');
    try {
      const result = await createParcelBooking({ ...payload(), clientFeeEstimate: quote.totalFee });
      onBookingComplete(result.parcel.trackingNumber);
      onClose();
    } catch (failure) {
      setQuote(null);
      setError(failure instanceof Error ? `Booking was not confirmed: ${failure.message}` : 'Booking was not confirmed. Please retry.');
    } finally { setBusy(false); }
  }

  const money = (value: number) => `${quote?.currency || 'LKR'} ${Number(value).toFixed(2)}`;

  useEffect(() => {
    if (!visible) return;
    // Android back button closes the sheet, like the Modal it replaces.
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (!busy) onClose(); return true; });
    return () => sub.remove();
  }, [visible, busy, onClose]);

  // Rendered inside the phone frame (not a Modal), so on web it stays in the mobile viewport.
  if (!visible) return null;

  return (
    <View style={s.overlay} accessibilityViewIsModal>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView style={ui.screen} contentContainerStyle={ui.page} keyboardShouldPersistTaps="handled">
          <ScreenHeader title="Book a delivery" subtitle="Get a live quote, then confirm your pickup" onBack={() => { if (!busy) onClose(); }} backLabel="Close booking" />
          <View style={s.chips}>
            <Text style={ui.chip}>{category}</Text>
            {initialPromoCode ? <Text style={ui.chip}>Promo {initialPromoCode}</Text> : null}
            <Text style={ui.chip}>Cash on delivery</Text>
          </View>

          {SECTIONS.map(section => (
            <View key={section.title} style={ui.card}>
              <Text style={[Type.section, { marginBottom: 4 }]}>{section.title}</Text>
              <View style={section.grid ? s.grid : s.stack}>
                {FIELDS.filter(field => section.keys.includes(field.key)).map(field => (
                  <View key={field.key} style={[s.field, section.grid && s.gridField]}>
                    <Text style={Type.label}>{field.label}</Text>
                    <TextInput
                      accessibilityLabel={field.label}
                      value={form[field.key]}
                      editable={!busy}
                      multiline={field.multiline}
                      placeholderTextColor={Colors.textMuted}
                      keyboardType={field.numeric ? 'decimal-pad' : field.phone ? 'phone-pad' : 'default'}
                      maxLength={field.multiline ? 1000 : 150}
                      onChangeText={value => { setForm(previous => ({ ...previous, [field.key]: value })); setQuote(null); setError(''); }}
                      style={[ui.input, field.multiline && ui.inputMultiline]}
                    />
                  </View>
                ))}
              </View>
            </View>
          ))}

          {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}

          {quote ? (
            <View style={[ui.card, s.quote]}>
              <Text style={Type.micro}>Your quote</Text>
              <Row label="Base fee" value={money(quote.baseFee)} />
              <Row label="Weight fee" value={money(quote.weightFee)} />
              {quote.distanceFee ? <Row label={`Distance fee (${quote.distanceKm ?? 10} km)`} value={money(quote.distanceFee)} /> : null}
              {quote.discount > 0 ? <Row label={`Discount${quote.appliedPromo ? ` (${quote.appliedPromo})` : ''}`} value={`- ${money(quote.discount)}`} highlight /> : null}
              <View style={s.totalRow}>
                <Text style={Type.bodyStrong}>Total</Text>
                <Text style={s.total}>{money(quote.totalFee)}</Text>
              </View>
              <Text style={Type.caption}>{quote.estimatedDelivery}. Priced for a standard {quote.distanceKm ?? 10} km route; payment is collected on delivery.</Text>
              {initialPromoCode && !quote.appliedPromo ? <Text style={Type.caption}>Promo code {initialPromoCode} is not valid and was not applied.</Text> : null}
              <TouchableOpacity disabled={busy} style={[ui.primaryButton, { marginTop: 8 }, busy && ui.disabled]} onPress={() => void confirm()}>
                <Text style={ui.primaryButtonText}>{busy ? 'Saving...' : 'Confirm delivery request'}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity disabled={busy} style={[ui.primaryButton, busy && ui.disabled]} onPress={() => void estimate()}>
              <Text style={ui.primaryButtonText}>{busy ? 'Calculating...' : 'Get delivery fee'}</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Row({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return <View style={s.row}><Text style={Type.caption}>{label}</Text><Text style={[Type.bodyStrong, highlight && { color: Colors.success }]}>{value}</Text></View>;
}

const SECTIONS: { title: string; keys: FieldKey[]; grid?: boolean }[] = [
  { title: 'Pickup', keys: ['senderName', 'senderPhone', 'pickupAddress'] },
  { title: 'Drop-off', keys: ['recipientName', 'recipientPhone', 'dropoffAddress'] },
  { title: 'Parcel', keys: ['weightKg', 'lengthCm', 'widthCm', 'heightCm'], grid: true },
  { title: 'Notes', keys: ['specialInstructions'] },
];

const s = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 50, elevation: 50, backgroundColor: Colors.background },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stack: { gap: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { gap: 6 },
  gridField: { flexBasis: '45%', flexGrow: 1 },
  quote: { gap: 8, borderColor: Colors.primaryBorder },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 10, marginTop: 2 },
  total: { fontSize: 24, fontWeight: '900', color: Colors.primary, letterSpacing: -0.5 },
});
