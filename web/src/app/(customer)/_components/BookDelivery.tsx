'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import StatusBadge from '../../../components/tracking/StatusBadge';
import { fetchApi } from '../../../lib/api';
import { getStoredUser, subscribeAuth } from '../../../lib/auth';
import { fetchHistory, formatDateTime, formatMoney, type ParcelSummary } from '../../../lib/tracking';

interface Zone { id: string; name: string }
interface Quote { totalFee: number; baseFee: number; weightFee: number; distanceFee: number; discount: number; appliedPromo?: string; estimatedDelivery: string }

const CATEGORIES = [
  { name: 'Parcels', icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4' },
  { name: 'Documents', icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
  { name: 'Electronics', icon: 'M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z' },
  { name: 'Gifts', icon: 'M12 8v13m0-13V4.5a2.5 2.5 0 115 0V8m-5 0V4.5a2.5 2.5 0 10-5 0V8m-3 0h16a1 1 0 011 1v3a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1zm1 5h14v7a2 2 0 01-2 2H6a2 2 0 01-2-2v-7z' },
];
const DETAILS = { pickupAddress: '', recipientName: '', recipientPhone: '', dropoffAddress: '', specialInstructions: '' };
const PARCEL = { category: 'Parcels', weightKg: '1', lengthCm: '20', widthCm: '15', heightCm: '10', distanceKm: '10', zoneId: '', promoCode: '' };
const inputClass = 'mt-1 block w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-medium outline-none focus:border-[#ff6600] focus:ring-2 focus:ring-orange-100';
const cardClass = 'rounded-3xl border border-slate-100 bg-white p-5 shadow-sm sm:p-6';
const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export default function BookDelivery() {
  const user = useSyncExternalStore(subscribeAuth, getStoredUser, () => null);
  const [sender, setSender] = useState<{ name?: string; phone?: string }>({});
  const [details, setDetails] = useState(DETAILS);
  const [parcel, setParcel] = useState(PARCEL);
  const [zones, setZones] = useState<Zone[]>([]);
  const [recent, setRecent] = useState<ParcelSummary[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [reloads, setReloads] = useState(0);
  // The latest price, tagged with the parcel details it was calculated for.
  const [priced, setPriced] = useState<{ key: string; quote?: Quote; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [booked, setBooked] = useState('');

  useEffect(() => {
    Promise.all([fetchApi<{ zones: Zone[] }>('/booking/zones'), fetchHistory({ limit: 3 })])
      .then(([areas, history]) => { setZones(areas.zones); setRecent(history.parcels); setLoadError(''); })
      .catch((e) => setLoadError(errorText(e, 'Unable to load your deliveries.')));
  }, [reloads]);

  const sizes = [parcel.weightKg, parcel.lengthCm, parcel.widthCm, parcel.heightCm].map(Number);
  const canPrice = Boolean(parcel.zoneId) && sizes.every((n) => n > 0) && sizes[0] <= 100 && parcel.distanceKm !== '' && Number(parcel.distanceKm) >= 0;
  const priceBody = JSON.stringify({
    category: parcel.category, zoneId: parcel.zoneId, distanceKm: Number(parcel.distanceKm),
    weightKg: sizes[0], lengthCm: sizes[1], widthCm: sizes[2], heightCm: sizes[3],
    promoCode: parcel.promoCode.trim() || undefined,
  });
  useEffect(() => {
    if (!canPrice) return;
    let active = true;
    const timer = setTimeout(() => {
      fetchApi<{ quote: Quote }>('/booking/quote', { method: 'POST', body: priceBody })
        .then(({ quote }) => { if (active) setPriced({ key: priceBody, quote }); })
        .catch((e) => { if (active) setPriced({ key: priceBody, error: errorText(e, 'Unable to calculate the price.') }); });
    }, 400);
    return () => { active = false; clearTimeout(timer); };
  }, [canPrice, priceBody, reloads]);
  const current = canPrice && priced?.key === priceBody ? priced : null;
  const quote = current?.quote;

  async function book(event: React.FormEvent) {
    event.preventDefault();
    if (!quote) return;
    setBusy(true);
    setError('');
    try {
      const result = await fetchApi<{ trackingNumber: string }>('/booking/create', {
        method: 'POST',
        body: JSON.stringify({
          ...JSON.parse(priceBody), ...details, paymentMethod: 'cod',
          senderName: sender.name ?? user?.fullName, senderPhone: sender.phone ?? user?.phone,
        }),
      });
      setBooked(result.trackingNumber);
      setDetails(DETAILS);
      setParcel(PARCEL);
      setReloads((n) => n + 1);
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(errorText(e, 'Unable to save your booking.'));
    } finally {
      setBusy(false);
    }
  }

  const detail = (key: keyof typeof DETAILS) => ({
    value: details[key], className: inputClass,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDetails({ ...details, [key]: e.target.value }),
  });
  const size = (key: 'weightKg' | 'lengthCm' | 'widthCm' | 'heightCm' | 'distanceKm') => ({
    type: 'number', required: true, step: 'any', min: key === 'distanceKm' ? 0 : 0.1,
    max: key === 'weightKg' ? 100 : key === 'distanceKm' ? 2000 : 500, value: parcel[key], className: inputClass,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setParcel({ ...parcel, [key]: e.target.value }),
  });
  const label = 'block text-xs font-bold text-slate-600';

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-8">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">Hello, {user?.fullName.trim().split(/\s+/)[0] || 'there'}</h1>
        <p className="mt-0.5 text-sm text-slate-500">Where would you like to send a parcel?</p>
      </div>

      {loadError && (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {loadError} <button type="button" onClick={() => setReloads((n) => n + 1)} className="ml-2 font-bold underline">Retry</button>
        </p>
      )}

      {booked ? (
        <div role="status" className="rounded-3xl border border-emerald-200 bg-emerald-50 p-6">
          <h2 className="text-lg font-black text-emerald-900">Your delivery is booked</h2>
          <p className="mt-1 text-sm text-emerald-900">Tracking number: <strong>{booked}</strong></p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href={`/history/${booked}`} className="rounded-xl bg-[#ff6600] px-4 py-2.5 text-xs font-black text-white">Track this delivery</Link>
            <button type="button" onClick={() => setBooked('')} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700">Send another parcel</button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between overflow-hidden rounded-3xl bg-gradient-to-r from-[#ff8c00] to-[#ffb800] px-6 text-white sm:px-8">
            <div className="py-6">
              <h2 className="text-xl font-black sm:text-2xl">Send anything, anywhere in Sri Lanka</h2>
              <p className="mt-1 text-sm">See the price before you book. Pay cash on delivery.</p>
            </div>
            <Image src="/hero-3d.png" alt="" width={288} height={192} className="hidden h-24 w-36 rounded-2xl object-cover sm:block" />
          </div>

          <form onSubmit={(e) => void book(e)} className="grid items-start gap-6 xl:grid-cols-[1fr_320px]">
            <div className="flex flex-col gap-6">
              <fieldset className={cardClass}>
                <legend className="sr-only">Parcel</legend>
                <h2 className="mb-4 font-black text-slate-900">1. What are you sending?</h2>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {CATEGORIES.map(({ name, icon }) => (
                    <button key={name} type="button" aria-pressed={parcel.category === name} onClick={() => setParcel({ ...parcel, category: name })}
                      className={`flex flex-col items-center gap-2 rounded-2xl border p-4 text-xs font-bold transition-colors ${parcel.category === name ? 'border-[#ff6600] bg-orange-50 text-[#c2410c]' : 'border-slate-100 text-slate-600 hover:border-orange-200'}`}>
                      <svg aria-hidden="true" className="h-6 w-6 text-[#ff6600]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg>
                      {name}
                    </button>
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className={label}>Weight (kg)<input {...size('weightKg')} /></label>
                  <label className={label}>Length (cm)<input {...size('lengthCm')} /></label>
                  <label className={label}>Width (cm)<input {...size('widthCm')} /></label>
                  <label className={label}>Height (cm)<input {...size('heightCm')} /></label>
                </div>
              </fieldset>

              <fieldset className={cardClass}>
                <legend className="sr-only">Pickup</legend>
                <h2 className="mb-4 font-black text-slate-900">2. Where do we pick it up?</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={label}>Your name<input required minLength={2} maxLength={150} className={inputClass} value={sender.name ?? user?.fullName ?? ''} onChange={(e) => setSender({ ...sender, name: e.target.value })} /></label>
                  <label className={label}>Your phone<input required type="tel" minLength={5} maxLength={30} className={inputClass} value={sender.phone ?? user?.phone ?? ''} onChange={(e) => setSender({ ...sender, phone: e.target.value })} /></label>
                  <label className={`${label} sm:col-span-2`}>Pickup address<input required minLength={3} maxLength={1000} {...detail('pickupAddress')} /></label>
                </div>
              </fieldset>

              <fieldset className={cardClass}>
                <legend className="sr-only">Delivery</legend>
                <h2 className="mb-4 font-black text-slate-900">3. Where is it going?</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={label}>Recipient name<input required minLength={2} maxLength={150} {...detail('recipientName')} /></label>
                  <label className={label}>Recipient phone<input required type="tel" minLength={5} maxLength={30} {...detail('recipientPhone')} /></label>
                  <label className={`${label} sm:col-span-2`}>Delivery address<input required minLength={3} maxLength={1000} {...detail('dropoffAddress')} /></label>
                  <label className={label}>Delivery area
                    <select required className={inputClass} value={parcel.zoneId} onChange={(e) => setParcel({ ...parcel, zoneId: e.target.value })}>
                      <option value="">Choose an area</option>
                      {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
                    </select>
                  </label>
                  <label className={label}>Distance (km, approximate)<input {...size('distanceKm')} /></label>
                  <label className={`${label} sm:col-span-2`}>Note for the courier (optional)<input maxLength={2000} {...detail('specialInstructions')} /></label>
                </div>
              </fieldset>
            </div>

            <aside className={`${cardClass} xl:sticky xl:top-8`}>
              <h2 className="font-black text-slate-900">Price</h2>
              <div aria-live="polite" className="mt-3 text-sm">
                {quote ? (
                  <dl className="space-y-2">
                    {([['Base fee', quote.baseFee], ['Weight', quote.weightFee], ['Distance', quote.distanceFee], ...(quote.discount ? [['Discount', -quote.discount]] : [])] as [string, number][]).map(([name, amount]) => (
                      <div key={name} className="flex justify-between text-slate-600"><dt>{name}</dt><dd>{formatMoney(amount)}</dd></div>
                    ))}
                    <div className="flex items-baseline justify-between border-t border-slate-100 pt-3 font-black text-slate-900"><dt>Total</dt><dd className="text-xl text-[#c2410c]">{formatMoney(quote.totalFee)}</dd></div>
                  </dl>
                ) : current?.error ? (
                  <p className="text-red-700">{current.error} <button type="button" className="font-bold underline" onClick={() => setReloads((n) => n + 1)}>Retry</button></p>
                ) : (
                  <p className="text-slate-500">{canPrice ? 'Calculating...' : 'Choose a delivery area to see the price.'}</p>
                )}
              </div>
              <label className={`${label} mt-4`}>Promo code (optional)<input maxLength={30} className={inputClass} value={parcel.promoCode} onChange={(e) => setParcel({ ...parcel, promoCode: e.target.value })} /></label>
              {quote && parcel.promoCode.trim() && !quote.appliedPromo && <p className="mt-1 text-xs text-red-700">This code is not valid.</p>}
              {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
              <button disabled={busy || !quote} className="mt-4 w-full rounded-xl bg-[#ff6600] px-4 py-3 text-sm font-black text-white hover:bg-[#ea580c] disabled:opacity-50">{busy ? 'Booking...' : 'Book delivery'}</button>
              <p className="mt-3 text-xs text-slate-500">Pay cash on delivery.{quote && ` ${quote.estimatedDelivery}.`}</p>
            </aside>
          </form>
        </>
      )}

      {recent && recent.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-black text-slate-900">Recent deliveries</h2>
            <Link href="/history" className="text-xs font-bold text-[#c2410c] hover:underline">View all</Link>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            {recent.map((item) => (
              <Link key={item.trackingNumber} href={`/history/${item.trackingNumber}`} className="rounded-2xl border border-slate-100 p-4 shadow-sm hover:border-orange-200">
                <div className="flex items-center justify-between gap-2"><span className="truncate text-xs font-black text-slate-900">{item.trackingNumber}</span><StatusBadge status={item.status} label={item.statusLabel} /></div>
                <p className="mt-2 truncate text-sm font-bold text-slate-700">To {item.recipientName}</p>
                <p className="mt-1 text-xs text-slate-500">{formatMoney(item.totalFee)} · {formatDateTime(item.bookedAt)}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
