'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import TrackingSearch from '../components/tracking/TrackingSearch';
import styles from './page.module.css';
import { useRouter } from 'next/navigation';

export default function HomePage() {
  const router = useRouter();
  const [pickup, setPickup] = useState('');
  const [delivery, setDelivery] = useState('');

  // Interactive Quick Rate Estimator State
  const [estWeight, setEstWeight] = useState<'1' | '3' | '10' | '25'>('1');
  const [estDistance, setEstDistance] = useState<'local' | 'metro' | 'island'>('local');
  const [estTier, setEstTier] = useState<'standard' | 'express'>('standard');

  const getEstimate = () => {
    let base = 350; // LKR Base (1kg)
    if (estWeight === '3') base += 150;
    if (estWeight === '10') base += 450;
    if (estWeight === '25') base += 1200;

    let dist = 100;
    if (estDistance === 'metro') dist = 300;
    if (estDistance === 'island') dist = 600;

    let subtotal = base + dist;
    if (estTier === 'express') subtotal *= 1.45;

    const min = Math.round(subtotal * 0.95);
    const max = Math.round(subtotal * 1.10);
    return {
      min: min.toLocaleString(),
      max: max.toLocaleString(),
      base: base.toLocaleString(),
      dist: dist.toLocaleString()
    };
  };

  const handleQuickShip = (e: React.FormEvent) => {
    e.preventDefault();
    if (pickup || delivery) {
      router.push(`/booking?pickup=${encodeURIComponent(pickup)}&delivery=${encodeURIComponent(delivery)}`);
    } else {
      router.push('/booking');
    }
  };

  const estimate = getEstimate();

  return (
    <div className={styles.home}>
      <div className={styles.wrap}>
        <section className={styles.hero} aria-labelledby="home-title">
          <div>
            <h1 id="home-title">Send a parcel.</h1>
            <p className={styles.intro}>Book a pickup from your doorstep for delivery across Sri Lanka.</p>
            <form onSubmit={handleQuickShip} className={styles.booking}>
              <div className={styles.fields}>
                <label>Pickup location<input value={pickup} onChange={e => setPickup(e.target.value)} placeholder="Town or address" /></label>
                <label>Delivery location<input value={delivery} onChange={e => setDelivery(e.target.value)} placeholder="Town or address" /></label>
              </div>
              <button className={styles.primary}>Book a pickup</button>
            </form>
            <a className={styles.link} href="#tracking">Track a parcel &rarr;</a>
          </div>
          <div className={styles.picture}><Image src="/hero-bg.jpg" alt="" fill priority sizes="(max-width: 720px) 100vw, 45vw" /></div>
        </section>

        <section id="services" className={styles.section}>
          <h2>Delivery services</h2>
          <div className={styles.details}>
            <div><h3>Personal deliveries</h3><p>Book a doorstep pickup and follow your parcel through to delivery.</p></div>
            <div><h3>Business deliveries</h3><p>Manage shipments and view delivery updates in the <Link href="/portal" className={styles.link}>merchant portal</Link>.</p></div>
          </div>
        </section>
        <section id="process" className={styles.section}>
          <h2>How it works</h2>
          <ol className="list-decimal space-y-3 pl-5">
            <li>Enter your pickup address, delivery address and parcel details.</li>
            <li>Review the quote and confirm your booking.</li>
            <li>Use your tracking number to follow the delivery.</li>
          </ol>
        </section>
        <section id="coverage" className={styles.section}>
          <h2>Delivery coverage</h2>
          <p>SwiftDrop serves routes across Sri Lanka, including Western, Central, Southern and Northern provinces.</p>
        </section>
        <section id="pricing" className={styles.section}>
          <div><h2>Delivery estimate</h2><p>Check the price range before booking.</p></div>
          <div>
            <div className={styles.options}>
              <label>Parcel weight<select value={estWeight} onChange={e => setEstWeight(e.target.value as typeof estWeight)}>{(['1','3','10','25'] as const).map(w => <option key={w} value={w}>{w} kg</option>)}</select></label>
              <label>Distance<select value={estDistance} onChange={e => setEstDistance(e.target.value as typeof estDistance)}><option value="local">Local</option><option value="metro">Metro</option><option value="island">Island-wide</option></select></label>
              <label>Service<select value={estTier} onChange={e => setEstTier(e.target.value as typeof estTier)}><option value="standard">Standard</option><option value="express">Express</option></select></label>
            </div>
            <div className={styles.result}><strong aria-live="polite">LKR {estimate.min} – {estimate.max}</strong><Link className={styles.link} href={`/booking?tier=${estTier}&weight=${estWeight}`}>Continue to booking &rarr;</Link></div>
          </div>
        </section>

        <section id="tracking" className={styles.section}>
          <div><h2>Track a parcel</h2><p>Use the tracking number from your booking confirmation.</p></div>
          <TrackingSearch />
        </section>
        <footer className={styles.footer}><b>swiftdrop<span>.</span></b><nav aria-label="Workspaces"><Link href="/tasks">Courier tasks</Link><Link href="/dispatch">Dispatch</Link><Link href="/portal">Merchant portal</Link></nav></footer>
      </div>
    </div>
  );
}
