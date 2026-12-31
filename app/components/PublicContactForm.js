'use client';

import {useRef, useState} from 'react';
import styles from './PublicHomepage.module.css';

export default function PublicContactForm() {
  const [state, setState] = useState({busy: false, error: '', sent: false});
  const sending = useRef(false);
  async function submit(event) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setState({busy: true, error: '', sent: false});
    try {
      const response = await fetch('/api/contact', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(Object.fromEntries(fields)), signal: AbortSignal.timeout(20000)});
      const result = await response.json();
      if (!response.ok || !result.ok) throw Error(result.error || 'Please try again or email info@digigraptek.com.');
      form.reset();
      setState({busy: false, error: '', sent: true});
    } catch (error) {
      setState({busy: false, error: error.name === 'TimeoutError' || error.name === 'TypeError' ? 'We could not confirm your enquiry was sent. Please email info@digigraptek.com or try again later.' : error.message, sent: false});
    } finally {sending.current = false;}
  }
  return <form className={styles.contactForm} onSubmit={submit} aria-label="Contact Enacsys" aria-busy={state.busy}>
    <div className={styles.contactFields}>
      <label htmlFor="contact-name">Name<input id="contact-name" name="name" placeholder="Your full name" autoComplete="name" maxLength={100} required disabled={state.busy}/></label>
      <label htmlFor="contact-phone">Mobile number<input id="contact-phone" name="phone" type="tel" placeholder="+91 Mobile number" autoComplete="tel" maxLength={25} pattern="[+0-9 ()\-]{7,25}" required disabled={state.busy}/></label>
      <label htmlFor="contact-email">Email address<input id="contact-email" name="email" type="email" placeholder="you@company.com" autoComplete="email" maxLength={254} required disabled={state.busy}/></label>
    </div>
    <div className={styles.contactTrap} aria-hidden="true"><label>Leave this blank<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
    <button type="submit" disabled={state.busy}>{state.busy ? 'Sending…' : 'Contact Us'} <span aria-hidden="true">&#8594;</span></button>
    <p className={styles.contactPrivacy}>By submitting, you agree that Digigraptek may contact you about your enquiry.</p>
    <div aria-live="polite" aria-atomic="true">{state.sent && <p className={styles.contactSuccess}>Thank you! Your enquiry has been sent. Our team will be in touch.</p>}{state.error && <p className={styles.contactError} role="alert">{state.error}</p>}</div>
  </form>;
}
