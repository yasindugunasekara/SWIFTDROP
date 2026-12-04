'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { fetchApi } from '../../../lib/api';


interface UnassignedParcel {
  id: string;
  trackingNumber: string;
  senderName: string;
  senderPhone: string;
  pickupAddress: string;
  recipientName: string;
  recipientPhone: string;
  deliveryAddress: string;
  weightKg: number;
  zone: string;
  totalFee: number;
  status: string;
  specialNotes?: string;
  createdAt: string;
}

interface CourierWorkload {
  id: string;
  name: string;
  email: string;
  phone: string;
  vehicleType: string;
  currentLoad: number;
  maxCapacity: number;
  status: 'AVAILABLE' | 'OPTIMAL' | 'NEAR_CAPACITY' | 'AT_CAPACITY' | 'OFFLINE';
  isOnline: boolean;
  distanceKm?: number;
  distanceLabel?: string;
  currentLocation?: { lat: number; lng: number; name?: string };
}

interface AiRecommendation {
  recommendedCourier: CourierWorkload;
  confidenceScore: number;
  reasoning: string;
  alternativeCouriers: Array<{ id: string; name: string; score: number }>;
}

export default function DispatcherDashboardPage() {
  const [activeZone, setActiveZone] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Data states
  const [parcels, setParcels] = useState<UnassignedParcel[]>([]);
  const [couriers, setCouriers] = useState<CourierWorkload[]>([]);
  const [selectedParcelId, setSelectedParcelId] = useState<string>('');
  const [selectedCourierId, setSelectedCourierId] = useState<string>('');
  const [aiRecommendation, setAiRecommendation] = useState<AiRecommendation | null>(null);

  // UI state
  const [loading, setLoading] = useState(true);
  const [assigning, setAssigning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [loadError, setLoadError] = useState('');

  const loadDashboardData = useCallback(() => {
    const zoneParam = activeZone !== 'all' ? `?zone=${encodeURIComponent(activeZone)}` : '';
    return Promise.all([
      fetchApi<{ parcels: UnassignedParcel[] }>(`/dispatch/unassigned${zoneParam}`),
      fetchApi<{ couriers: CourierWorkload[] }>('/dispatch/couriers')
    ]).then(([parcelsData, couriersData]) => {
      setParcels(parcelsData.parcels);
      setCouriers(couriersData.couriers);
      setLoadError('');
      setSelectedParcelId(current =>
        parcelsData.parcels.some(p => p.id === current) ? current : parcelsData.parcels[0]?.id ?? '');
    }).catch((err) => {
      setLoadError(err instanceof Error ? err.message : 'Unable to load dispatch data.');
    }).finally(() => setLoading(false));
  }, [activeZone]);

  const reload = () => {
    setLoading(true);
    void loadDashboardData();
  };

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  // Suggest a courier when the selected parcel changes; the dispatcher can still pick another.
  useEffect(() => {
    if (!selectedParcelId) return;
    let active = true;
    fetchApi<{ recommendation: AiRecommendation }>('/dispatch/smart-match', {
      method: 'POST',
      body: JSON.stringify({ parcelId: selectedParcelId })
    })
      .then(({ recommendation }) => {
        if (!active) return;
        setAiRecommendation(recommendation);
        setSelectedCourierId(recommendation.recommendedCourier.id);
      })
      .catch(() => { if (active) setAiRecommendation(null); });
    return () => { active = false; };
  }, [selectedParcelId]);

  // Selected Parcel Object
  const selectedParcel = parcels.find(p => p.id === selectedParcelId);

  // Filtered parcels based on search query
  const filteredParcels = parcels.filter(p => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.trackingNumber.toLowerCase().includes(q) ||
      p.senderName.toLowerCase().includes(q) ||
      p.recipientName.toLowerCase().includes(q) ||
      p.deliveryAddress.toLowerCase().includes(q) ||
      p.zone.toLowerCase().includes(q)
    );
  });

  // Assign Parcel to Selected Courier
  const handleAssign = async () => {
    if (!selectedParcel || !selectedCourierId) return;
    const targetCourier = couriers.find(c => c.id === selectedCourierId);

    if (targetCourier && !targetCourier.isOnline) {
      setStatusMessage({ type: 'error', text: `Cannot assign: Courier '${targetCourier.name}' is currently offline.` });
      return;
    }

    if (targetCourier && targetCourier.currentLoad >= targetCourier.maxCapacity) {
      setStatusMessage({ type: 'error', text: `Cannot assign: Courier '${targetCourier.name}' has reached maximum vehicle capacity (${targetCourier.maxCapacity} stops).` });
      return;
    }

    setAssigning(true);
    setStatusMessage(null);

    try {
      await fetchApi('/dispatch/assign', {
        method: 'POST',
        body: JSON.stringify({
          courierId: selectedCourierId,
          parcelId: selectedParcel.id,
          notes: 'Dispatched from Fleet Operations Console'
        })
      });

      setStatusMessage({
        type: 'success',
        text: `Parcel ${selectedParcel.trackingNumber} assigned to ${targetCourier?.name || 'courier'}.`
      });

      // Update state locally
      setParcels(prev => prev.filter(p => p.id !== selectedParcel.id));
      setCouriers(prev => prev.map(c => {
        if (c.id === selectedCourierId) {
          const newLoad = c.currentLoad + 1;
          return {
            ...c,
            currentLoad: newLoad,
            status: newLoad >= c.maxCapacity ? 'AT_CAPACITY' : newLoad >= 10 ? 'NEAR_CAPACITY' : newLoad >= 5 ? 'OPTIMAL' : 'AVAILABLE'
          };
        }
        return c;
      }));

      // Pick next parcel
      const remaining = parcels.filter(p => p.id !== selectedParcel.id);
      setSelectedParcelId(remaining[0]?.id ?? '');
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Assignment failed. Check connection or courier availability.'
      });
    } finally {
      setAssigning(false);
    }
  };

  // Batch Auto-Match All Unassigned Parcels
  const handleBatchAutoMatch = async () => {
    if (parcels.length === 0) {
      setStatusMessage({ type: 'error', text: 'No unassigned parcels in queue to dispatch.' });
      return;
    }

    const availableCouriers = couriers.filter(c => c.isOnline && c.currentLoad < c.maxCapacity);
    if (availableCouriers.length === 0) {
      setStatusMessage({ type: 'error', text: 'No online couriers with available capacity to receive batch assignments.' });
      return;
    }

    setAssigning(true);
    setStatusMessage(null);

    try {
      const batchIds = parcels.map(p => p.id);
      // Fill the courier with the most free capacity
      const target = availableCouriers.reduce((best, c) => c.maxCapacity - c.currentLoad > best.maxCapacity - best.currentLoad ? c : best);
      const maxAllocatable = target.maxCapacity - target.currentLoad;
      const parcelsToAssign = batchIds.slice(0, maxAllocatable);

      const res = await fetchApi<{ success: boolean; message: string }>('/dispatch/assign', {
        method: 'POST',
        body: JSON.stringify({
          courierId: target.id,
          parcelIds: parcelsToAssign,
          notes: 'Automated fleet batch dispatch'
        })
      });

      setStatusMessage({
        type: res.success ? 'success' : 'error',
        text: `${res.message} (${target.name})`
      });

      await loadDashboardData();
    } catch (err) {
      setStatusMessage({ type: 'error', text: err instanceof Error ? err.message : 'Batch dispatch failed.' });
    } finally {
      setAssigning(false);
    }
  };

  // Helper for courier status badge styles
  const getStatusBadge = (status: CourierWorkload['status']) => {
    switch (status) {
      case 'AVAILABLE':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'OPTIMAL':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'NEAR_CAPACITY':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'AT_CAPACITY':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'OFFLINE':
      default:
        return 'bg-slate-100 text-slate-500 border-slate-200';
    }
  };

  return (
    <div className="w-full min-h-screen bg-white flex flex-col xl:flex-row font-sans antialiased text-slate-800">
      
      {/* ========================================================================= */}
      {/* MAIN CONTENT (Unassigned Queue & Live Matching) */}
      {/* ========================================================================= */}
      <main className="flex-1 min-w-0 p-6 sm:p-8 lg:p-9 bg-white flex flex-col gap-7 overflow-y-auto">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Dispatch
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              {loading ? 'Loading...' : loadError ? 'Dispatch data unavailable' : `${parcels.length} parcels waiting for a courier.`}
            </p>
          </div>

          <div className="flex items-center gap-3 bg-[#f8f8f6] border border-slate-200/60 rounded-full px-5 py-2.5 w-full sm:w-96 shadow-inner focus-within:border-[#ff6600] focus-within:ring-2 focus-within:ring-orange-100 transition-all">
            <svg className="w-4 h-4 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              placeholder="Search tracking #, recipient, or zone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-transparent border-none outline-none text-xs sm:text-sm text-slate-800 placeholder-slate-400 w-full"
            />
          </div>
        </div>

        {loadError && (
          <div role="alert" className="p-4 rounded-2xl text-xs font-bold border bg-red-50 text-red-800 border-red-200">
            {loadError} <button type="button" className="ml-2 underline" onClick={reload}>Retry</button>
          </div>
        )}

        {/* Status Notification Toast */}
        {statusMessage && (
          <div
            className={`p-4 rounded-2xl text-xs font-bold border transition-all ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-red-50 text-red-800 border-red-200'
            }`}
          >
            {statusMessage.text}
          </div>
        )}

        {/* Priority Dispatch Banner */}
        <div className="relative rounded-3xl bg-gradient-to-r from-[#ff8c00] via-[#ffa200] to-[#ffb800] p-7 sm:p-8 text-white overflow-hidden shadow-lg shadow-orange-500/15 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="relative z-10 max-w-md">
            <span className="text-[10px] font-black uppercase tracking-wider bg-white/20 px-2.5 py-1 rounded-full inline-block mb-3">
              Bulk assignment
            </span>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight mb-2">
              Assign waiting parcels
            </h2>
            <p className="text-xs text-white/90 leading-relaxed mb-5">
              Assigns the parcels listed below to the courier with the most free capacity, up to their limit.
            </p>
            <button
              onClick={handleBatchAutoMatch}
              disabled={assigning || parcels.length === 0}
              className="px-6 py-2.5 bg-white hover:bg-orange-50 text-[#ff6600] font-black text-xs sm:text-sm rounded-full shadow-md transition-all cursor-pointer disabled:opacity-50"
            >
              {assigning ? 'Allocating...' : `Assign ${parcels.length} parcels`}
            </button>
          </div>

          <div className="w-44 h-36 sm:w-56 sm:h-44 relative flex-shrink-0 flex items-center justify-center">
            <img
              src="/service-tracking.jpg"
              alt="Dispatch Map"
              className="w-full h-full object-contain filter drop-shadow-xl rounded-2xl"
            />
          </div>
        </div>

        {/* Regional Zone Selector Chips */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-black text-slate-900 tracking-tight">
              Regional Delivery Zones
            </h3>
            <span className="text-xs font-bold text-[#ff6600]">
              {parcels.length} unassigned parcels
            </span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {[
              { id: 'all', label: 'All zones' },
              { id: 'Western Province', label: 'Western Province' },
              { id: 'Central Province', label: 'Central Kandy' },
              { id: 'Southern Coastal', label: 'Southern Coastal' },
              { id: 'Island-wide', label: 'Island-Wide' },
            ].map((z) => (
              <button
                key={z.id}
                onClick={() => { if (z.id !== activeZone) { setLoading(true); setActiveZone(z.id); } }}
                className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  activeZone === z.id
                    ? 'bg-[#ff6600] text-white shadow-md shadow-orange-500/20'
                    : 'bg-white text-slate-600 border border-slate-200 hover:border-orange-200 hover:text-[#ff6600]'
                }`}
              >
                {z.label}
              </button>
            ))}
          </div>
        </div>

        {/* Featured Unassigned Parcel Station (Selected Item) */}
        {selectedParcel ? (
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-100 shadow-[0_8px_30px_rgb(0,0,0,0.03)] flex flex-col md:flex-row gap-8 items-center">
            <div className="w-full md:w-5/12 flex flex-col items-center justify-center p-6 bg-orange-50/50 rounded-2xl border border-orange-100">
              <div className="w-28 h-28 rounded-2xl overflow-hidden mb-3">
                <img src="/service-express.jpg" alt="Express Parcel" className="w-full h-full object-contain" />
              </div>
              <span className="text-sm font-black text-slate-900">#{selectedParcel.trackingNumber}</span>
              <span className="text-[11px] text-slate-500 text-center mt-1">
                {selectedParcel.pickupAddress.split(',')[0]} &rarr; {selectedParcel.deliveryAddress.split(',')[0]} &bull; {selectedParcel.weightKg} kg
              </span>
              <span className="text-xs font-black text-[#ff6600] mt-1">
                LKR {selectedParcel.totalFee.toFixed(2)}
              </span>
            </div>

            <div className="w-full md:w-7/12 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black text-[#ff6600] uppercase tracking-wider bg-orange-50 px-2.5 py-1 rounded-full border border-orange-100">
                  UNASSIGNED IN QUEUE
                </span>
                <span className="text-xs font-bold text-slate-500">
                  Zone: <strong className="text-slate-800">{selectedParcel.zone}</strong>
                </span>
              </div>

              <div>
                <h3 className="text-xl font-black text-slate-900">Assign Delivery Courier</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Sender: {selectedParcel.senderName} &bull; Recipient: {selectedParcel.recipientName} ({selectedParcel.recipientPhone})
                </p>
                {selectedParcel.specialNotes && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200/60 rounded-lg p-2 mt-2">
                    Note: {selectedParcel.specialNotes}
                  </p>
                )}
              </div>

              {/* Courier suggestion */}
              {aiRecommendation && (
                <div className="p-3.5 bg-orange-50/70 border border-orange-200 rounded-2xl text-xs text-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div>
                      <div className="font-bold text-[#ff6600] flex items-center gap-1.5">
                        <span>Suggested courier</span>
                        <span className="text-[10px] bg-white px-1.5 py-0.2 rounded border border-orange-200 text-slate-700">
                          {Math.round(aiRecommendation.confidenceScore * 100)}% Match
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">{aiRecommendation.reasoning}</p>
                    </div>
                  </div>
                  {aiRecommendation.recommendedCourier && selectedCourierId !== aiRecommendation.recommendedCourier.id && (
                    <button
                      type="button"
                      onClick={() => setSelectedCourierId(aiRecommendation.recommendedCourier.id)}
                      className="px-3 py-1 bg-[#ff6600] text-white text-[11px] font-bold rounded-lg shadow-sm whitespace-nowrap hover:bg-[#e55c00] cursor-pointer"
                    >
                      Select
                    </button>
                  )}
                </div>
              )}

              {/* Courier Selection Dropdown */}
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block mb-1.5">
                  Select courier
                </label>
                <select
                  value={selectedCourierId}
                  onChange={(e) => setSelectedCourierId(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:border-[#ff6600]"
                >
                  {couriers.map((c) => (
                    <option key={c.id} value={c.id} disabled={!c.isOnline || c.currentLoad >= c.maxCapacity}>
                      {c.name} ({c.vehicleType}) — Load: {c.currentLoad}/{c.maxCapacity} [{c.status}] {!c.isOnline ? '(OFFLINE)' : c.currentLoad >= c.maxCapacity ? '(FULL)' : `${c.distanceLabel ? `(${c.distanceLabel})` : ''}`}
                    </option>
                  ))}
                </select>
              </div>

              {/* Confirm Assignment Action */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleAssign}
                  disabled={assigning || !selectedCourierId}
                  className="w-full py-3.5 bg-[#ff9900] hover:bg-[#ff8800] text-white rounded-xl font-black text-xs shadow-md shadow-orange-500/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  {assigning ? 'Assigning...' : 'Assign parcel'}
                </button>
              </div>
            </div>
          </div>
        ) : !loading && !loadError && (
          <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-3xl">
            <span className="text-sm font-bold text-slate-500">No parcels are waiting in this zone.</span>
          </div>
        )}

        {/* Unassigned Parcels Interactive Queue Table */}
        {filteredParcels.length > 0 && (
          <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm">
            <h3 className="text-sm font-black text-slate-900 tracking-tight mb-4">
              Queued Parcels Table ({filteredParcels.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400 font-bold uppercase text-[10px]">
                    <th className="pb-3">Tracking</th>
                    <th className="pb-3">Recipient</th>
                    <th className="pb-3">Destination</th>
                    <th className="pb-3">Weight</th>
                    <th className="pb-3">Fee</th>
                    <th className="pb-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredParcels.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedParcelId(p.id)}
                      className={`hover:bg-orange-50/40 cursor-pointer transition-colors ${
                        selectedParcelId === p.id ? 'bg-orange-50/60 font-semibold' : ''
                      }`}
                    >
                      <td className="py-3 text-slate-900 font-bold">#{p.trackingNumber}</td>
                      <td className="py-3">{p.recipientName}</td>
                      <td className="py-3 max-w-xs truncate text-slate-600">{p.deliveryAddress}</td>
                      <td className="py-3">{p.weightKg} kg</td>
                      <td className="py-3 text-[#ff6600] font-bold">LKR {p.totalFee.toFixed(2)}</td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedParcelId(p.id);
                          }}
                          className="px-2.5 py-1 bg-white border border-slate-200 hover:border-orange-500 text-[#ff6600] text-[10px] font-bold rounded-lg"
                        >
                          Select
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Live Courier Capacity Monitoring */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-black text-slate-900 tracking-tight">
              Live Courier Fleet Capacity &amp; Workload Balancer
            </h3>
            <span className="text-xs font-bold text-slate-400">
              {couriers.filter(c => c.isOnline).length} / {couriers.length} Couriers Online
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {couriers.map((c) => {
              const percent = Math.min(100, Math.round((c.currentLoad / c.maxCapacity) * 100));
              return (
                <div
                  key={c.id}
                  onClick={() => c.isOnline && c.currentLoad < c.maxCapacity && setSelectedCourierId(c.id)}
                  className={`bg-white p-4 rounded-2xl border transition-all cursor-pointer ${
                    selectedCourierId === c.id
                      ? 'border-[#ff6600] shadow-md shadow-orange-500/10 ring-1 ring-[#ff6600]'
                      : 'border-slate-100 shadow-sm hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold text-slate-900">{c.name}</h4>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getStatusBadge(c.status)}`}>
                      {c.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mb-2 flex items-center justify-between">
                    <span>{c.vehicleType}</span>
                    <span>{c.distanceLabel}</span>
                  </div>

                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        c.currentLoad >= c.maxCapacity ? 'bg-red-500' : c.currentLoad >= 10 ? 'bg-amber-500' : 'bg-[#ff6600]'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <div className="text-[11px] font-bold text-slate-700 text-right mt-1.5">
                    {c.currentLoad} / {c.maxCapacity} stops ({percent}%)
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </main>

      {/* ========================================================================= */}
      {/* RIGHT PANEL (Fleet Control, Realtime Queue) */}
      {/* ========================================================================= */}
      <aside className="w-full xl:w-72 bg-white border-t xl:border-t-0 xl:border-l border-slate-100 p-6 flex flex-col justify-between flex-shrink-0">
        <div>
          {/* Top Bar */}
          <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100">
            <span className="text-xs font-black text-slate-900">Fleet Operations Desk</span>
          </div>

          {/* Queue KPI Card */}
          <div className="mb-6">
            <span className="text-xs font-black text-slate-900 block mb-2.5">
              Live Queue Status
            </span>

            <div className="rounded-2xl bg-gradient-to-r from-[#ff8c00] to-[#ffa500] p-4 text-white shadow-md flex items-center justify-between gap-3">
              <div className="bg-white rounded-xl px-4 py-2 text-slate-900 shadow-sm">
                <span className="text-[10px] text-slate-400 block font-medium">Unassigned</span>
                <span className="text-xl font-black text-slate-900">{parcels.length} Parcels</span>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={reload}
                  className="p-2.5 rounded-xl bg-white/20 hover:bg-white/30 backdrop-blur-sm transition-all flex flex-col items-center justify-center cursor-pointer"
                  title="Sync with Live Database"
                >
                  <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  <span className="text-[8px] font-bold text-white mt-0.5">Sync</span>
                </button>
              </div>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="grid grid-cols-2 gap-3 mb-6">
            <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-100 text-center">
              <div className="text-[11px] text-slate-400 font-bold uppercase">Active Riders</div>
              <div className="text-2xl font-black text-slate-900 mt-0.5">
                {couriers.filter(c => c.isOnline).length}
              </div>
            </div>
            <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-100 text-center">
              <div className="text-[11px] text-slate-400 font-bold uppercase">Max Vehicle Cap</div>
              <div className="text-2xl font-black text-[#ff6600] mt-0.5">{couriers[0]?.maxCapacity ?? '-'}</div>
            </div>
          </div>

        </div>

        {/* Action Button */}
        <div className="mt-6 pt-4 border-t border-slate-100">
          <Link
            href="/config"
            className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-2 group cursor-pointer mb-2 text-center"
          >
            <span>Configure Pricing &amp; Zones &rarr;</span>
          </Link>
          <button
            type="button"
            onClick={handleBatchAutoMatch}
            disabled={assigning || parcels.length === 0}
            className="w-full py-3.5 bg-[#ff9900] hover:bg-[#ff8800] text-white font-black text-sm rounded-xl shadow-md shadow-orange-500/20 transition-all flex items-center justify-center gap-2 group cursor-pointer disabled:opacity-50"
          >
            <span>Assign waiting parcels</span>
          </button>
        </div>
      </aside>

    </div>
  );
}
