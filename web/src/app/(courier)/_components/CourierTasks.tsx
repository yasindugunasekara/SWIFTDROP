'use client';

import { useCallback, useEffect, useState } from 'react';
import StatusBadge from '../../../components/tracking/StatusBadge';
import LoadingState from '../../../components/ui/LoadingState';
import PrivateImage from '../../../components/ui/PrivateImage';
import { fetchApi } from '../../../lib/api';
import { formatMoney, type ParcelStatus } from '../../../lib/tracking';

interface Job {
  id: string; trackingNumber: string; status: ParcelStatus; weightKg: number; totalFee: number; specialNotes?: string | null;
  senderName: string; senderPhone: string; pickupAddress: string;
  recipientName: string; recipientPhone: string; deliveryAddress: string;
  latestProof?: { photoUrl: string } | null;
}

const LABELS: Partial<Record<ParcelStatus, string>> = {
  ASSIGNED: 'To pick up', PICKED_UP: 'Picked up', IN_TRANSIT: 'In transit', OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered', FAILED: 'Delivery failed', RETURNED: 'Returned', CANCELLED: 'Cancelled',
};
const NEXT: Partial<Record<ParcelStatus, { status: ParcelStatus; action: string }>> = {
  ASSIGNED: { status: 'PICKED_UP', action: 'I picked it up' },
  PICKED_UP: { status: 'IN_TRANSIT', action: 'Start the trip' },
  IN_TRANSIT: { status: 'OUT_FOR_DELIVERY', action: 'Out for delivery' },
  OUT_FOR_DELIVERY: { status: 'DELIVERED', action: 'Mark as delivered' },
  FAILED: { status: 'OUT_FOR_DELIVERY', action: 'Try delivery again' },
};
const REASONS = ['Recipient not available', 'Wrong address', 'Recipient refused the parcel', 'Could not enter the building', 'Bad weather or blocked road', 'Other'];
const label = (status: ParcelStatus) => LABELS[status] ?? status.replaceAll('_', ' ').toLowerCase();
const isDone = (job: Job) => ['DELIVERED', 'RETURNED', 'CANCELLED'].includes(job.status);
const inputClass = 'mt-1 block w-full rounded-xl border border-slate-200 p-3 text-sm font-medium outline-none focus:border-[#ff6600] focus:ring-2 focus:ring-orange-100';

function Stop({ title, name, phone, address }: { title: string; name: string; phone: string; address: string }) {
  return (
    <div>
      <p className="text-xs font-bold text-slate-500">{title}</p>
      <p className="mt-1 font-bold text-slate-900">{name}</p>
      <p className="text-sm text-slate-600">{address}</p>
      <a href={`tel:${phone}`} className="text-sm font-bold text-[#c2410c] hover:underline">{phone}</a>
    </div>
  );
}

export default function CourierTasks() {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [failing, setFailing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => fetchApi<{ assignedJobs: Job[] }>('/courier/jobs')
    .then((data) => setJobs(data.assignedJobs))
    .catch((e) => setMessage({ ok: false, text: e instanceof Error ? e.message : 'Unable to load your deliveries.' })), []);
  useEffect(() => { void load(); }, [load]);

  const visible = (jobs ?? []).filter((job) => isDone(job) === showDone);
  const selected = visible.find((job) => job.id === selectedId) ?? visible[0];
  const next = selected && NEXT[selected.status];
  const needsPhoto = next?.status === 'DELIVERED' && !selected?.latestProof;

  const resetForm = () => { setNote(''); setReason(''); setFailing(false); };
  const select = (id: string) => { setSelectedId(id); setMessage(null); resetForm(); };

  async function save(request: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage(null);
    try {
      await request();
      setMessage({ ok: true, text: success });
      await load();
      return true;
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Unable to save. Please retry.' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function advance(job: Job, status: ParcelStatus) {
    const saved = await save(() => fetchApi(`/courier/jobs/${job.id}/status`, {
      method: 'PATCH', body: JSON.stringify({ status, note: note.trim() || undefined }),
    }), `${job.trackingNumber}: ${label(status)}.`);
    if (saved) resetForm();
  }
  async function fail(event: React.FormEvent, job: Job) {
    event.preventDefault();
    const saved = await save(() => fetchApi(`/courier/jobs/${job.id}/fail`, {
      method: 'POST', body: JSON.stringify({ failureReason: reason, recipientNote: note.trim() || undefined }),
    }), `${job.trackingNumber}: ${label('FAILED')}.`);
    if (saved) resetForm();
  }
  function upload(job: Job, input: HTMLInputElement) {
    const photo = input.files?.[0];
    input.value = '';
    if (!photo) return;
    const body = new FormData();
    body.append('photo', photo);
    void save(() => fetchApi(`/courier/jobs/${job.id}/proof`, { method: 'POST', body }), 'Photo saved.');
  }

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">My deliveries</h1>
          <p className="mt-0.5 text-sm text-slate-500">Parcels assigned to you today.</p>
        </div>
        <button type="button" disabled={busy} onClick={() => { setMessage(null); void load(); }} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:border-[#ff6600]">Refresh</button>
      </div>

      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={`rounded-2xl border p-4 text-sm font-bold ${message.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`}>{message.text}</p>
      )}

      {!jobs ? (!message && <LoadingState label="Loading your deliveries..." />) : (
        <>
          <div className="flex gap-2">
            {[false, true].map((done) => (
              <button key={String(done)} type="button" aria-pressed={showDone === done} onClick={() => { setShowDone(done); select(''); }}
                className={`rounded-full px-4 py-2 text-xs font-bold ${showDone === done ? 'bg-[#ff6600] text-white' : 'border border-slate-200 text-slate-600 hover:border-orange-200'}`}>
                {done ? 'Done' : 'To do'} ({jobs.filter((job) => isDone(job) === done).length})
              </button>
            ))}
          </div>

          {!selected ? (
            <p className="rounded-3xl border border-slate-100 p-10 text-center text-sm text-slate-500">
              {showDone ? 'Nothing finished yet today.' : 'No deliveries to do. New parcels appear here when a dispatcher assigns them to you.'}
            </p>
          ) : (
            <div className="grid items-start gap-6 lg:grid-cols-[300px_1fr]">
              <ul className="flex flex-col gap-3">
                {visible.map((job) => (
                  <li key={job.id}>
                    <button type="button" aria-pressed={job.id === selected.id} disabled={busy} onClick={() => select(job.id)}
                      className={`w-full rounded-2xl border p-4 text-left ${job.id === selected.id ? 'border-[#ff6600] bg-orange-50' : 'border-slate-100 hover:border-orange-200'}`}>
                      <span className="flex items-center justify-between gap-2"><span className="truncate text-xs font-black text-slate-900">{job.trackingNumber}</span><StatusBadge status={job.status} label={label(job.status)} /></span>
                      <span className="mt-2 block text-sm font-bold text-slate-800">{job.recipientName}</span>
                      <span className="block text-xs text-slate-500">{job.deliveryAddress}</span>
                    </button>
                  </li>
                ))}
              </ul>

              <section aria-label={`Delivery ${selected.trackingNumber}`} className="rounded-3xl border border-slate-100 p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-black text-slate-900">{selected.trackingNumber}</h2>
                  <StatusBadge status={selected.status} label={label(selected.status)} />
                </div>
                <p className="mt-1 text-sm text-slate-500">{selected.weightKg} kg · Delivery fee {formatMoney(selected.totalFee)}</p>
                <div className="mt-5 grid gap-5 border-t border-slate-100 pt-5 sm:grid-cols-2">
                  <Stop title="Pick up from" name={selected.senderName} phone={selected.senderPhone} address={selected.pickupAddress} />
                  <Stop title="Deliver to" name={selected.recipientName} phone={selected.recipientPhone} address={selected.deliveryAddress} />
                </div>
                {selected.specialNotes && <p className="mt-5 rounded-2xl bg-slate-50 p-4 text-sm text-slate-700"><strong>Note:</strong> {selected.specialNotes}</p>}

                {(selected.latestProof || next?.status === 'DELIVERED') && (
                  <div className="mt-5 border-t border-slate-100 pt-5">
                    <p className="text-sm font-bold text-slate-900">Proof photo</p>
                    {selected.latestProof && <PrivateImage src={selected.latestProof.photoUrl} alt="Proof of delivery" className="mt-2 h-40 w-full rounded-2xl object-cover sm:w-64" />}
                    {next?.status === 'DELIVERED' && (
                      <label className="mt-2 block text-xs font-bold text-slate-600">
                        {selected.latestProof ? 'Replace the photo' : 'Add a photo before you mark it as delivered'}
                        <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={busy} onChange={(e) => upload(selected, e.target)} className="mt-2 block w-full text-sm" />
                      </label>
                    )}
                  </div>
                )}

                {next && (
                  <form onSubmit={(e) => void fail(e, selected)} className="mt-5 border-t border-slate-100 pt-5">
                    {failing && (
                      <label className="mb-3 block text-xs font-bold text-slate-600">Why did the delivery fail?
                        <select required value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass}>
                          <option value="">Choose a reason</option>
                          {REASONS.map((item) => <option key={item}>{item}</option>)}
                        </select>
                      </label>
                    )}
                    <label className="block text-xs font-bold text-slate-600">Note (optional)<input maxLength={1500} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} /></label>
                    <div className="mt-4 flex flex-wrap gap-3">
                      {failing ? (
                        <>
                          <button disabled={busy} className="rounded-xl bg-red-600 px-5 py-3 text-sm font-black text-white disabled:opacity-50">{busy ? 'Saving...' : 'Save as failed'}</button>
                          <button type="button" disabled={busy} onClick={resetForm} className="rounded-xl px-5 py-3 text-sm font-bold text-slate-600">Cancel</button>
                        </>
                      ) : (
                        <>
                          <button type="button" disabled={busy || needsPhoto} onClick={() => void advance(selected, next.status)} className="rounded-xl bg-[#ff6600] px-5 py-3 text-sm font-black text-white hover:bg-[#ea580c] disabled:opacity-50">{busy ? 'Saving...' : next.action}</button>
                          {['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'].includes(selected.status) && (
                            <button type="button" disabled={busy} onClick={() => setFailing(true)} className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700">Delivery failed</button>
                          )}
                        </>
                      )}
                    </div>
                  </form>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
