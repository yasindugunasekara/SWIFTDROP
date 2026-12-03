'use client';

import { useCallback, useEffect, useState } from 'react';
import { fetchApi } from '../../../lib/api';

interface DeliveryAttempt {
  id: string;
  event_type: string;
  payload: { parcel?: { trackingNumber?: string } };
  response_code: number | null;
  response_body: string | null;
  attempt_count: number;
  max_retries: number;
  is_dead_letter: boolean;
}
interface Endpoint { targetUrl: string; signingSecret: string; events: string[] }

const succeeded = (d: DeliveryAttempt) => (d.response_code ?? 0) >= 200 && (d.response_code ?? 0) < 300;
const outcome = (d: DeliveryAttempt) => succeeded(d)
  ? { type: 'success' as const, text: `Your server accepted the webhook (HTTP ${d.response_code}).` }
  : { type: 'error' as const, text: d.response_code ? `Your server responded with HTTP ${d.response_code}.` : 'Your server could not be reached.' };
const message = (e: unknown, fallback: string) => ({ type: 'error' as const, text: e instanceof Error ? e.message : fallback });

export default function WebhooksPanel() {
  const [endpoint, setEndpoint] = useState<Endpoint | null>(null);
  const [url, setUrl] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const secret = endpoint?.signingSecret ?? '';
  const [showSecret, setShowSecret] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [activeTab, setActiveTab] = useState<'all' | 'dlq' | 'delivered' | 'guide'>('all');
  const [isSaving, setIsSaving] = useState(false);
  const [isPinging, setIsPinging] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selectedDelivery, setSelectedDelivery] = useState<DeliveryAttempt | null>(null);

  // Subscribed events
  const [selectedEvents, setSelectedEvents] = useState<string[]>([
    'PARCEL_STATUS_UPDATED',
    'PARCEL_DELIVERED',
    'PARCEL_FAILED'
  ]);

  const [deliveries, setDeliveries] = useState<DeliveryAttempt[]>([]);

  const load = useCallback(() => {
    Promise.all([
      fetchApi<{ endpoint: Endpoint | null }>('/webhooks/endpoints'),
      fetchApi<{ attempts: DeliveryAttempt[] }>('/webhooks/deliveries'),
    ]).then(([saved, history]) => {
      setEndpoint(saved.endpoint);
      if (saved.endpoint) { setUrl(saved.endpoint.targetUrl); setSelectedEvents(saved.endpoint.events); }
      setDeliveries(history.attempts);
      setLoaded(true);
      setLoadError('');
    }).catch((e) => setLoadError(e instanceof Error ? e.message : 'Unable to load webhooks.'));
  }, []);
  useEffect(() => { load(); }, [load]);

  const handleCopySecret = () => {
    navigator.clipboard.writeText(secret);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  };

  const handleSaveEndpoint = async () => {
    setIsSaving(true);
    setStatusMessage(null);
    try {
      const res = await fetchApi<{ endpoint: Endpoint }>('/webhooks/endpoints', {
        method: 'POST',
        body: JSON.stringify({ targetUrl: url.trim(), events: selectedEvents }),
      });
      setEndpoint(res.endpoint);
      setStatusMessage({ type: 'success', text: 'Webhook saved.' });
    } catch (e) {
      setStatusMessage(message(e, 'The webhook could not be saved.'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendTestPing = async () => {
    setIsPinging(true);
    setStatusMessage(null);
    try {
      const { delivery } = await fetchApi<{ delivery: DeliveryAttempt }>('/webhooks/endpoints/test', { method: 'POST' });
      setDeliveries((prev) => [delivery, ...prev]);
      setStatusMessage(outcome(delivery));
    } catch (e) {
      setStatusMessage(message(e, 'The test could not be sent.'));
    } finally {
      setIsPinging(false);
    }
  };

  const handleRetry = async (deliveryId: string) => {
    setRetryingId(deliveryId);
    setStatusMessage(null);
    try {
      const { delivery } = await fetchApi<{ delivery: DeliveryAttempt }>(`/webhooks/deliveries/${deliveryId}/retry`, { method: 'POST' });
      setDeliveries((prev) => prev.map((d) => (d.id === deliveryId ? delivery : d)));
      setStatusMessage(outcome(delivery));
    } catch (e) {
      setStatusMessage(message(e, 'The retry failed.'));
    } finally {
      setRetryingId(null);
    }
  };

  const toggleEvent = (eventKey: string) => {
    setSelectedEvents((prev) =>
      prev.includes(eventKey) ? prev.filter((e) => e !== eventKey) : [...prev, eventKey]
    );
  };

  // Filtered lists & metrics
  const deadLetters = deliveries.filter((d) => d.is_dead_letter);
  const delivered = deliveries.filter(succeeded);

  const displayedDeliveries =
    activeTab === 'dlq' ? deadLetters : activeTab === 'delivered' ? delivered : deliveries;

  const successRate = deliveries.length > 0 ? `${Math.round((delivered.length / deliveries.length) * 100)}%` : '-';

  if (!loaded) {
    return loadError
      ? <p role="alert" className="text-sm text-red-800">{loadError} <button type="button" onClick={load} className="ml-2 font-bold underline">Retry</button></p>
      : <p role="status" className="text-sm text-slate-500">Loading webhooks...</p>;
  }

  return (
    <div>
      <div>
        {/* Status Notification Toast */}
        {statusMessage && (
          <div
            className={`mb-6 p-4 rounded-2xl border text-xs font-bold flex items-center justify-between transition-all ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2">
              <span>{statusMessage.text}</span>
            </div>
            <button onClick={() => setStatusMessage(null)} className="text-slate-400 hover:text-slate-700">
              ✕
            </button>
          </div>
        )}

        {/* Quick Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
              Endpoint Status
            </span>
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${endpoint ? 'bg-emerald-500' : 'bg-slate-300'}`} />
              <span className="text-sm font-black text-slate-900">{endpoint ? 'Active' : 'Not set up'}</span>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
              Sent
            </span>
            <span className="text-xl font-black text-slate-900">{deliveries.length}</span>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
              Success Rate
            </span>
            <span className="text-xl font-black text-emerald-600">{successRate}</span>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
              Failed
            </span>
            <div className="flex items-center gap-2">
              <span className={`text-xl font-black ${deadLetters.length > 0 ? 'text-red-500' : 'text-slate-900'}`}>
                {deadLetters.length}
              </span>
              {deadLetters.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">
                  Needs Attention
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Configuration Card */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-100 shadow-[0_8px_30px_rgb(0,0,0,0.03)] mb-8">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-black text-slate-900 tracking-tight">
                Webhook URL
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                SwiftDrop sends a signed POST request to this address. It must be reachable from the internet.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSendTestPing}
              disabled={isPinging || !endpoint}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-bold text-xs rounded-xl whitespace-nowrap"
            >
              {isPinging ? 'Sending...' : 'Send test'}
            </button>
          </div>

          {/* URL Input */}
          <div className="mb-4">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              URL
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://your-store.com/api/webhooks/swiftdrop"
                className="flex-1 p-3.5 rounded-xl border border-slate-200 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-[#ff6600] focus:ring-2 focus:ring-orange-100 transition-all bg-slate-50/50"
              />
              <button
                onClick={handleSaveEndpoint}
                disabled={isSaving || !url.trim() || selectedEvents.length === 0}
                className="px-6 py-3.5 bg-[#ff6600] hover:bg-[#ea580c] disabled:opacity-50 text-white font-black text-xs rounded-xl shadow-md shadow-orange-500/20 transition-all cursor-pointer whitespace-nowrap"
              >
                {isSaving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>

          {/* Event Subscriptions */}
          <div className="mb-5 pt-3 border-t border-slate-100">
            <label className="block text-xs font-bold text-slate-700 mb-2">
              Send a webhook when:
            </label>
            <div className="flex flex-wrap gap-2.5">
              {[
                { id: 'PARCEL_STATUS_UPDATED', label: 'Status changes' },
                { id: 'PARCEL_DELIVERED', label: 'Delivered' },
                { id: 'PARCEL_FAILED', label: 'Delivery failed' },
              ].map((ev) => {
                const isSelected = selectedEvents.includes(ev.id);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleEvent(ev.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-orange-50 border-orange-300 text-[#ff6600]'
                        : 'bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-700'
                    }`}
                  >
                    {ev.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Signing Secret Box */}
          {endpoint && <div className="p-4 bg-orange-50/60 border border-orange-200/70 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <span className="text-xs font-bold text-slate-800 block">Signing secret</span>
              <div className="flex items-center gap-2 mt-1">
                <code className="text-[#ff6600] font-mono text-xs font-black select-all bg-white/80 px-2.5 py-1 rounded-lg border border-orange-200">
                  {showSecret ? secret : `${secret.substring(0, 10)}••••••••••••••••••••••••`}
                </code>
                <button
                  type="button"
                  onClick={() => setShowSecret(!showSecret)}
                  className="text-[11px] font-bold text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  {showSecret ? 'Hide' : 'Reveal'}
                </button>
              </div>
              <span className="block text-[11px] text-slate-400 mt-1">
                Used to create the <code className="font-mono text-slate-600 font-bold">X-SwiftDrop-Signature</code> header. Never share this secret publicly.
              </span>
            </div>

            <button
              onClick={handleCopySecret}
              className="px-4 py-2 bg-white hover:bg-orange-50 text-[#ff6600] border border-orange-200 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer whitespace-nowrap self-stretch sm:self-auto text-center"
            >
              {copiedSecret ? 'Copied' : 'Copy secret'}
            </button>
          </div>}
        </div>

        {/* Tab Navigation & Deliveries Table */}
        <div className="bg-white rounded-3xl border border-slate-100 shadow-[0_8px_30px_rgb(0,0,0,0.03)] overflow-hidden">
          {/* Header & Tabs */}
          <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-black text-slate-900 tracking-tight">
                Delivery history
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Every webhook sent to your URL and how your server responded.
              </p>
            </div>

            <div className="flex items-center bg-slate-100 p-1 rounded-2xl text-xs font-bold">
              <button
                onClick={() => setActiveTab('all')}
                className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                  activeTab === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                All ({deliveries.length})
              </button>
              <button
                onClick={() => setActiveTab('dlq')}
                className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'dlq' ? 'bg-white text-red-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <span>Failed</span>
                {deadLetters.length > 0 && (
                  <span className="w-4 h-4 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center font-bold">
                    {deadLetters.length}
                  </span>
                )}
              </button>
              <button
                onClick={() => setActiveTab('delivered')}
                className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                  activeTab === 'delivered' ? 'bg-white text-emerald-600 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Delivered ({delivered.length})
              </button>
              <button
                onClick={() => setActiveTab('guide')}
                className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                  activeTab === 'guide' ? 'bg-white text-[#ff6600] shadow-xs' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Verification Guide
              </button>
            </div>
          </div>

          {/* Verification Guide Tab */}
          {activeTab === 'guide' ? (
            <div className="p-6 sm:p-8 space-y-6">
              <div>
                <h4 className="text-sm font-black text-slate-900 mb-2">How to Verify SwiftDrop Webhooks</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Every HTTP request sent to your registered webhook URL includes the <code className="text-[#ff6600] font-mono font-bold">X-SwiftDrop-Signature</code> header.
                  You can verify the signature by computing an HMAC SHA-256 of the raw request body with your Signing Secret.
                </p>
              </div>

              <div className="p-4 bg-slate-900 text-slate-100 rounded-2xl font-mono text-xs overflow-x-auto">
                <span className="text-slate-400 block mb-2">{'// Node.js Verification Example (Express)'}</span>
                <pre>{`const crypto = require('crypto');

app.post('/webhooks/swiftdrop', express.raw({ type: 'application/json' }), (req, res) => {
  const signature = req.headers['x-swiftdrop-signature'];
  const timestamp = req.headers['x-swiftdrop-timestamp'];
  const secret = process.env.SWIFTDROP_WEBHOOK_SECRET;

  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(\`\${timestamp}.\${req.body}\`)
    .digest('hex');

  if (signature === expectedSignature) {
    console.log('Authenticated webhook from SwiftDrop:', JSON.parse(req.body));
    return res.status(200).json({ received: true });
  }

  return res.status(401).send('Invalid signature');
});`}</pre>
              </div>
            </div>
          ) : (
            /* Deliveries Table */
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-400 font-bold uppercase tracking-wider">
                    <th className="py-3.5 px-6">Event</th>
                    <th className="py-3.5 px-6">Tracking Number</th>
                    <th className="py-3.5 px-6">Response</th>
                    <th className="py-3.5 px-6">Attempts</th>
                    <th className="py-3.5 px-6">Status</th>
                    <th className="py-3.5 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedDeliveries.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                        No delivery logs in this view.
                      </td>
                    </tr>
                  ) : (
                    displayedDeliveries.map((a) => {
                      const isSuccess = succeeded(a);
                      const isDead = a.is_dead_letter;

                      return (
                        <tr key={a.id} className="hover:bg-orange-50/20 transition-colors">
                          <td className="py-4 px-6 font-bold text-slate-900">
                            <span className="font-mono text-xs">{a.event_type}</span>
                          </td>
                          <td className="py-4 px-6 font-mono text-slate-600 font-bold">
                            {a.payload.parcel?.trackingNumber ?? '-'}
                          </td>
                          <td className="py-4 px-6">
                            <span
                              className={`inline-flex items-center gap-1.5 font-bold px-2 py-0.5 rounded-full text-[11px] ${
                                isSuccess
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-red-50 text-red-600 border border-red-200'
                              }`}
                            >
                                                            <span>{a.response_code || 'No response'}</span>
                            </span>
                          </td>
                          <td className="py-4 px-6 text-slate-500">
                            <span className="font-bold text-slate-700">{a.attempt_count}</span>
                            <span className="text-[11px] text-slate-400"> / {a.max_retries}</span>
                          </td>
                          <td className="py-4 px-6">
                            {isDead ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-red-50 text-red-600 border border-red-200 inline-flex items-center gap-1">
                                Failed
                              </span>
                            ) : isSuccess ? (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-600 border border-emerald-200">
                                Delivered
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-amber-50 text-amber-700 border border-amber-200">
                                Waiting to retry
                              </span>
                            )}
                          </td>
                          <td className="py-4 px-6 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => setSelectedDelivery(a)}
                                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-bold transition-all cursor-pointer"
                              >
                                Inspect
                              </button>
                              {(!isSuccess || isDead) && (
                                <button
                                  onClick={() => handleRetry(a.id)}
                                  disabled={retryingId === a.id}
                                  className="px-2.5 py-1.5 bg-[#ff6600] hover:bg-[#ea580c] disabled:opacity-50 text-white rounded-lg text-[11px] font-black shadow-xs transition-all cursor-pointer"
                                >
                                  {retryingId === a.id ? 'Retrying...' : 'Retry Now'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Payload Detail Modal */}
        {selectedDelivery && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
            <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-slate-100 max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    Webhook Delivery Detail: <span className="font-mono text-[#ff6600]">{selectedDelivery.id}</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Inspecting signed payload and HTTP response state.
                  </p>
                </div>
                <button
                  onClick={() => setSelectedDelivery(null)}
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold text-sm cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 overflow-y-auto py-4 space-y-4">
                {/* Headers Info */}
                <div>
                  <span className="text-xs font-bold text-slate-700 block mb-1">
                    HTTP Request Headers Dispatched:
                  </span>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl font-mono text-[11px] space-y-1 text-slate-700">
                    <div><span className="font-bold text-[#ff6600]">Content-Type:</span> application/json</div>
                    <div><span className="font-bold text-[#ff6600]">X-SwiftDrop-Signature:</span> HMAC SHA-256 (64 hex characters)</div>
                    <div><span className="font-bold text-[#ff6600]">X-SwiftDrop-Event:</span> {selectedDelivery.event_type}</div>
                  </div>
                </div>

                {/* Payload */}
                <div>
                  <span className="text-xs font-bold text-slate-700 block mb-1">JSON Payload Body:</span>
                  <pre className="p-3 bg-slate-900 text-slate-100 rounded-xl font-mono text-[11px] overflow-x-auto max-h-56">
                    {JSON.stringify(selectedDelivery.payload, null, 2)}
                  </pre>
                </div>

                {/* Response */}
                <div>
                  <span className="text-xs font-bold text-slate-700 block mb-1">Receiver Response:</span>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl font-mono text-[11px] text-slate-700">
                    <span className="font-bold">Status:</span> {selectedDelivery.response_code || 'No response'}
                    <div className="mt-1">
                      <span className="font-bold">Body:</span> {selectedDelivery.response_body || 'No response body returned'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-400">
                  {!succeeded(selectedDelivery) ? (
                    <span className="text-red-500 font-bold">Not delivered</span>
                  ) : (
                    <span className="text-emerald-600 font-bold">Delivered</span>
                  )}
                </span>
                <div className="flex gap-2">
                  {!succeeded(selectedDelivery) && (
                    <button
                      onClick={() => {
                        handleRetry(selectedDelivery.id);
                        setSelectedDelivery(null);
                      }}
                      className="px-4 py-2 bg-[#ff6600] hover:bg-[#ea580c] text-white font-black text-xs rounded-xl shadow-xs cursor-pointer"
                    >
                      Retry Delivery
                    </button>
                  )}
                  <button
                    onClick={() => setSelectedDelivery(null)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
