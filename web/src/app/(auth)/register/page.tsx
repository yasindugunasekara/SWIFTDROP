'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import styles from '../login/login.module.css';
import AuthBackButton from '../AuthBackButton';

export default function RegisterPage() {
  const submitting = useRef(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<'CUSTOMER' | 'COURIER' | 'MERCHANT'>('CUSTOMER');
  const [details, setDetails] = useState({ phone: '', address: '', vehicleType: 'Motorcycle', vehicleNumber: '', companyName: '', registrationNumber: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [requiresConfirmation, setRequiresConfirmation] = useState(true);
  const [successMessage, setSuccessMessage] = useState('');
  const [step, setStep] = useState<1 | 2>(1);
  const firstAccountInput = useRef<HTMLInputElement>(null);
  const firstDetailsInput = useRef<HTMLInputElement>(null);
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current !== step) {
      (step === 1 ? firstAccountInput : firstDetailsInput).current?.focus();
      previousStep.current = step;
    }
  }, [step]);

  const continueToDetails = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (fullName.trim().length < 2 || /[\u0000-\u001f\u007f]/.test(fullName)) { setError('Enter a valid full name with at least 2 characters.'); return; }
    if (new TextEncoder().encode(password).length > 72) { setError('Password must be at most 72 UTF-8 bytes.'); return; }
    if (password !== confirmPassword) { setError('Passwords do not match.'); return; }
    setStep(2);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting.current) return;
    setError('');
    if (fullName.trim().length < 2 || /[\u0000-\u001f\u007f]/.test(fullName)) { setError('Enter a valid full name with at least 2 characters.'); return; }
    if (new TextEncoder().encode(password).length > 72) { setError('Password must be at most 72 UTF-8 bytes.'); return; }
    if (password !== confirmPassword) { setError('Passwords do not match.'); return; }
    submitting.current = true; setBusy(true);
    try {
      const base = '/api/v1';
      const response = await fetch(`${base}/auth/${role === 'CUSTOMER' ? 'register' : 'register-application'}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
        body: JSON.stringify({ fullName, email, password, confirmPassword, ...(role === 'CUSTOMER' ? { role } : {
          application: { role, phone: details.phone, address: details.address, ...(role === 'COURIER'
            ? { vehicleType: details.vehicleType, vehicleNumber: details.vehicleNumber }
            : { companyName: details.companyName, registrationNumber: details.registrationNumber }) },
        }) }),
        signal: AbortSignal.timeout(20000),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const messages = ['fullName', 'email', 'password', 'confirmPassword'].flatMap(name =>
          Array.isArray(result.fields?.[name]) ? result.fields[name].slice(0, 1) : []);
        setError(messages.length ? messages.join(' ') : result.error || 'Unable to create your account. Please try again.');
        return;
      }
      setPassword(''); setConfirmPassword('');
      setRequiresConfirmation(result.requiresEmailConfirmation !== false);
      setSuccessMessage(result.message || 'Check your email to confirm your account.');
      setSuccess(true);
    } catch {
      setError('We could not reach the signup service. Check your connection and try again.');
    } finally { submitting.current = false; setBusy(false); }
  };

  return (
    <div className={styles.page}>
      <header className={styles.bar}>
        <div><Link href="/" className={styles.brand} aria-label="SwiftDrop home">swiftdrop<span>.</span></Link><AuthBackButton /></div>
      </header>
      <section className={styles.panel} aria-labelledby="register-title">
        {success ? <div role="status">
          <h1 id="register-title">{requiresConfirmation ? 'Check your email' : 'Account created'}</h1>
          <p>{successMessage}</p>
          <p className={styles.footer}><Link href="/login">Continue to sign in</Link></p>
        </div> : <>
        <h1 id="register-title">Create an account</h1>
        <div className={styles.field}>
          <label htmlFor="account-type">Account type</label>
          <div className={styles.workspace}>
            <select id="account-type" value={role} disabled={busy} onChange={event => {
              setRole(event.target.value as typeof role);
              setStep(1);
              setError('');
            }}>
              <option value="CUSTOMER">Customer</option>
              <option value="COURIER">Courier</option>
              <option value="MERCHANT">Business</option>
            </select>
          </div>
        </div>
        {role !== 'CUSTOMER' && <p className={styles.stepNotice} role="status">
          Step {step} of 2 · {step === 1 ? 'Account details' : role === 'MERCHANT' ? 'Business details' : 'Courier details'} · Staff approval required
        </p>}
        <form onSubmit={role !== 'CUSTOMER' && step === 1 ? continueToDetails : handleRegister} aria-label="Create account" aria-busy={busy}>
          {error && <p className={styles.alert} role="alert">{error}</p>}
          {step === 1 && <>
          <div className={styles.field}>
            <label htmlFor="register-name">Full name</label>
            <div>
            <input ref={firstAccountInput} id="register-name" name="fullName" type="text" autoComplete="name" required minLength={2} maxLength={150} disabled={busy}
              value={fullName} onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name" />
            </div>
          </div>
          <div className={styles.field}>
            <label htmlFor="register-email">Email address</label>
            <div>
            <input id="register-email" name="email" type="email" autoComplete="email" required maxLength={255} disabled={busy}
              value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com" />
            </div>
          </div>
          <div className={styles.field}>
            <label htmlFor="register-password">Password</label>
            <div className={styles.password}>
              <input id="register-password" name="password" type={showPassword ? 'text' : 'password'}
                autoComplete="new-password" required minLength={8} maxLength={72} disabled={busy} value={password}
                onChange={(e) => setPassword(e.target.value)} placeholder="Create a password"
                aria-describedby="password-hint" />
              <button type="button" className={styles.toggle} disabled={busy} aria-label={showPassword ? 'Hide passwords' : 'Show passwords'}
                aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Hide' : 'Show'}</button>
            </div>
            <p id="password-hint" className={styles.hint}>At least 8 characters.</p>
          </div>
          <div className={styles.field}>
            <label htmlFor="register-confirm-password">Confirm password</label>
            <div>
              <input id="register-confirm-password" name="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password"
                required maxLength={72} disabled={busy} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)}
                placeholder="Repeat your password" />
            </div>
          </div>
          </>}
          {role !== 'CUSTOMER' && step === 2 && <>
            {(['phone', 'address', ...(role === 'MERCHANT' ? ['companyName', 'registrationNumber'] : details.vehicleType === 'Bicycle' ? [] : ['vehicleNumber'])] as Array<keyof typeof details>).map(key => <div className={styles.field} key={key}>
              <label htmlFor={`application-${key}`}>{{ phone: 'Phone number', address: 'Address / delivery area', companyName: 'Company name', registrationNumber: 'Business registration number', vehicleNumber: 'Vehicle registration number', vehicleType: 'Vehicle type' }[key]}</label>
              <input ref={key === 'phone' ? firstDetailsInput : undefined} id={`application-${key}`} required disabled={busy} maxLength={key === 'address' ? 300 : key === 'phone' || key === 'vehicleNumber' ? 30 : key === 'companyName' ? 255 : 100}
                value={details[key]} onChange={event => setDetails(previous => ({ ...previous, [key]: event.target.value }))} />
            </div>)}
            {role === 'COURIER' && <div className={styles.field}><label htmlFor="vehicle-type">Vehicle type</label>
              <div className={styles.workspace}><select id="vehicle-type" disabled={busy} value={details.vehicleType} onChange={event => setDetails(previous => ({ ...previous, vehicleType: event.target.value }))}>
                {['Motorcycle', 'Car', 'Van', 'Bicycle'].map(value => <option key={value}>{value}</option>)}
              </select></div></div>}
          </>}
          <div className={styles.signupButtonRow}>{step === 2 && <button type="button" className={styles.previousStep} disabled={busy} onClick={() => { setStep(1); setError(''); }}>Back</button>}<button type="submit" disabled={busy} className={styles.primary}>{busy ? 'Submitting...' : role === 'CUSTOMER' ? 'Create account' : step === 1 ? 'Continue' : 'Submit application'}</button></div>
        </form>
        <p className={styles.footer}>Already have an account? <Link href="/login">Sign in</Link></p>
        </>}
      </section>
    </div>
  );
}
