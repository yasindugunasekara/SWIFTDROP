'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchApi } from '../../../lib/api';
import s from './admin-pages.module.css';

interface Application {
  id: string; full_name: string; email: string; requested_role: string; details: Record<string, string>;
  status: string; review_note: string | null; created_at: string; reviewed_at: string | null;
}
// A tab shown within this window is reused as is; older ones refresh quietly.
const FRESH_MS = 60_000;
type Cached = { items: Application[]; at: number };

export default function AdminApplications() {
  const [status, setStatus] = useState('PENDING');
  const [cache, setCache] = useState<Record<string, Cached | undefined>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const request = useRef<Record<string, number>>({});
  const pending = useRef(false);
  const mounted = useRef(true);
  const cached = cache[status];
  const applications = cached?.items ?? [];
  const loading = !cached && !error;
  // Each status keeps its own request counter, so a slow answer for one tab
  // never overwrites another tab or a newer answer for the same tab.
  const load = useCallback((target: string) => {
    const version = (request.current[target] = (request.current[target] ?? 0) + 1);
    const current = () => mounted.current && version === request.current[target];
    return fetchApi<{ applications: Application[] }>(`/auth/applications?status=${target}`, { cache: 'no-store' }).then(data => {
      if (current()) { setCache(previous => ({ ...previous, [target]: { items: data.applications, at: Date.now() } })); setError(''); }
    }).catch(() => { if (current()) setError('We could not load applications. Please try again.'); });
  }, []);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const entry = cache[status];
    if (!entry || Date.now() - entry.at > FRESH_MS) void load(status);
    // Only a tab change decides whether to load; cache updates must not re-trigger it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, load]);
  async function refresh() {
    setRefreshing(true); setError('');
    try { await load(status); } finally { if (mounted.current) setRefreshing(false); }
  }
  async function review(id: string, decision: 'APPROVED' | 'REJECTED') {
    if (pending.current) return;
    const note = (notes[id] || '').trim();
    if (note.length < 3) { setError('Enter a review note of at least 3 characters.'); return; }
    pending.current = true; setBusy(id); setError(''); setMessage('');
    try { await fetchApi(`/auth/applications/${id}`, { method: 'PATCH', body: JSON.stringify({ decision, note }) });
      setMessage(`Application ${decision.toLowerCase()}. The account role and review were saved.`);
      // Drop the reviewed card at once, forget the destination tab so it loads
      // fresh when opened, then confirm the pending list with the server.
      setCache(previous => ({ ...previous, [decision]: undefined,
        PENDING: previous.PENDING && { ...previous.PENDING, items: previous.PENDING.items.filter(item => item.id !== id) } }));
      void load('PENDING');
    } catch { setError('The review could not be saved. Refresh the list and try again.'); }
    finally { pending.current = false; setBusy(''); }
  }
  return <div className={s.page}>
    <div className={s.heading}><div><div className={s.eyebrow}>PARTNER ONBOARDING</div><h1>Account applications</h1><p>Welcome the right partners. Review courier and business applications in one place.</p></div><span className={s.icon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M9 5H5v16h14V5h-4M9 3h6v4H9zM8 13l2 2 5-5"/></svg></span></div>
    <div className={s.toolbar}><div className={s.tabs} aria-label="Application status">{['PENDING','APPROVED','REJECTED'].map(value=><button key={value} disabled={!!busy} aria-pressed={status===value} onClick={()=>{if(status!==value){setError('');setMessage('');setStatus(value);}}}>{value.charAt(0)+value.slice(1).toLowerCase()}</button>)}</div><button className={s.secondary} disabled={loading||refreshing||!!busy} onClick={()=>void refresh()}>{refreshing?'Refreshing...':'Refresh'}</button></div>
    {error&&<div className={s.notice} role="alert">{error}</div>}{message&&<div className={s.success} role="status">{message}</div>}
    {loading?<div className={s.empty} role="status"><span className={s.spinner}/>Getting applications ready...</div>:!applications.length?<div className={s.empty}><span className={s.icon} aria-hidden="true">✓</span><h2>{error?'Applications are unavailable':`No ${status.toLowerCase()} applications`}</h2><p>{error?'Use Refresh to try again.':'New partner requests will appear here when they are submitted.'}</p></div>:<div className={s.grid}>{applications.map(a=><article className={s.card} key={a.id}>
      <div className={s.cardTop}><span className={s.avatar} aria-hidden="true">{a.full_name.charAt(0)}</span><div className={s.person}><h2>{a.full_name}</h2><p>{a.email}</p></div><span className={s.badge}>{a.requested_role==='MERCHANT'?'Business':'Courier'}</span></div>
      <div className={s.cardBody}><div className={s.meta}><span>Submitted {new Date(a.created_at).toLocaleDateString()}</span><span>•</span><span>{a.status.charAt(0)+a.status.slice(1).toLowerCase()}</span></div><dl className={s.details}>{Object.entries(a.details).filter(([key])=>key!=='requestedRole').map(([key,value])=><div key={key}><dt>{({phone:'Phone',address:'Address / delivery area',vehicleType:'Vehicle',vehicleNumber:'Vehicle registration',companyName:'Company',registrationNumber:'Business registration'} as Record<string,string>)[key]||key}</dt><dd>{value||'Not provided'}</dd></div>)}</dl>
      {status==='PENDING'?<><label className={s.field} htmlFor={`note-${a.id}`}>Review note<textarea id={`note-${a.id}`} placeholder="Add a short note about your decision..." maxLength={500} minLength={3} disabled={!!busy} value={notes[a.id]||''} onChange={e=>setNotes(previous=>({...previous,[a.id]:e.target.value}))}/></label><div className={s.actions}><button disabled={!!busy} className={s.primary} onClick={()=>void review(a.id,'APPROVED')}>{busy===a.id?'Saving...':'Approve application'}</button><button disabled={!!busy} className={s.danger} onClick={()=>void review(a.id,'REJECTED')}>Reject</button></div></>:<div className={s.review}><strong>Review note</strong><p>{a.review_note}</p>{a.reviewed_at&&<p>Reviewed {new Date(a.reviewed_at).toLocaleDateString()}</p>}</div>}
      </div></article>)}</div>}
  </div>;
}
