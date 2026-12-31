import PublicContactForm from './PublicContactForm';
import styles from './PublicHomepage.module.css';

function Phone({dashboard = false}) {
  return <div className={`${styles.showcasePhone} ${dashboard ? styles.phoneFront : styles.phoneBack}`}>
    <div className={styles.phoneNotch}/>
    <div className={styles.phoneScreen}>
      <div className={styles.phoneStatus}><span>9:41</span><span aria-hidden="true">••• ▰</span></div>
      <div className={styles.phoneHeader}><span>enacsys.</span><span aria-hidden="true">☰</span></div>
      <div className={styles.phoneContent}>
        <span className={styles.phoneEyebrow}>WORKSPACE PREVIEW</span>
        <strong className={styles.phoneTitle}>{dashboard ? 'Your day, at a glance.' : 'People come first.'}</strong>
        {dashboard ? <>
          <div className={styles.phoneTiles}><div><span>Memberships</span><b>Organized</b></div><div><span>Attendance</span><b>Connected</b></div></div>
          <div className={styles.phoneChart}><strong>Attendance overview</strong><div>{[40,65,48,82,60,95,72].map((height,i)=><span key={i} style={{height: height + '%'}}/>)}</div><small>Illustrative activity</small></div>
          <div className={styles.phoneActivity}><span>✓</span><div><strong>One connected workflow</strong><small>From registration to renewal</small></div></div>
          <div className={styles.phoneQuick}><span>Members</span><span>Plans</span><span>Reports</span></div>
        </> : <>
          <div className={styles.phoneSearch}>Find a member <span aria-hidden="true">⌕</span></div>
          <div className={styles.phoneMember}><span>AM</span><strong>Alex Morgan<small>Sample member profile</small></strong><b>Active</b></div>
          <div className={styles.phoneProfile}><small>MEMBERSHIP</small><strong>All the details.<br/>In one place.</strong><div><span>Profile</span><b>Complete</b></div><div><span>Attendance</span><b>Linked</b></div><div><span>Renewal</span><b>Track dates</b></div></div>
          <div className={styles.phoneActivity}><span>✓</span><div><strong>Ready for the next step</strong><small>Review the member journey</small></div></div>
        </>}
      </div>
      <div className={styles.phoneNavigation}><span>⌂<small>Home</small></span><span>♙<small>Members</small></span><span>▥<small>Reports</small></span></div>
    </div>
  </div>;
}

export function MobileShowcase() {
  return <section className={styles.mobileSection} aria-labelledby="mobile-title">
    <div className={styles.mobileInner}>
      <div className={styles.phones} role="img" aria-label="Illustrative mobile workspace showing a member profile and attendance dashboard"><div aria-hidden="true"><Phone/><Phone dashboard/></div><span className={styles.phonesCaption}>Illustrative workspace previews</span></div>
      <div className={styles.mobileCopy}><span className={styles.eyebrow}>YOUR WORKSPACE, WHEREVER YOU ARE</span><h2 id="mobile-title">Big picture.<br/><span>Smaller screen.</span></h2><p>Keep your organization close, even when you are away from your desk. Open Enacsys in your mobile browser to access your workspace, review member details and follow daily activity.</p><ul><li>Member details and membership information in one place.</li><li>Attendance and reports within your assigned access.</li><li>A responsive workspace for your phone, tablet and desktop.</li></ul><a href="/login" target="_blank" rel="noopener noreferrer">Open your workspace <span aria-hidden="true">&#8599;</span></a><small>No app download needed. Sign in through your browser.</small></div>
    </div>
  </section>;
}

export function ContactSection() {
  return <section id="contact" className={styles.contactSection} aria-labelledby="contact-title"><div className={styles.contactInner}><span className={styles.contactEyebrow}>LET’S TALK ABOUT YOUR ORGANIZATION</span><h2 id="contact-title">A more connected workspace<br/>{' '}starts with a conversation.</h2><p>Tell us how to reach you. Our team can help you explore membership management, attendance and everyday operations with Enacsys.</p><PublicContactForm/></div></section>;
}

export function PublicFooter() {
  return <footer className={styles.siteFooter}><div className={styles.footerColumns}>
    <div className={styles.footerIntro}><a href="/" className={styles.footerWordmark}>enacsys<span>.</span></a><p>Bring your members, attendance, plans and people together in one connected workspace.</p><a href="https://www.digigraptek.com/" target="_blank" rel="noopener noreferrer" className={styles.footerCompany}>A solution by Digigraptek &#8599;</a></div>
    <div><h2>Explore Enacsys</h2><a href="#features">Features</a><a href="#how-it-works">How it works</a><a href="#contact">Contact us</a><a href="/login" target="_blank" rel="noopener noreferrer">Login &#8599;</a></div>
    <div><h2>One workspace</h2><p>Member management</p><p>Biometric &amp; QR attendance</p><p>Plans, payments &amp; renewals</p><p>Branches, teams &amp; reports</p></div>
    <div className={styles.footerContact}><h2>Get in touch</h2><a href="mailto:info@digigraptek.com">info@digigraptek.com</a><a href="tel:+919230965297">+91 92309 65297</a><a href="https://www.digigraptek.com/" target="_blank" rel="noopener noreferrer">www.digigraptek.com &#8599;</a><p>Let’s find the right setup<br/>for your organization.</p></div>
  </div><div className={styles.footerBottom}><p>&copy; {new Date().getFullYear()} <a href="https://www.digigraptek.com/" target="_blank" rel="noopener noreferrer">Digigraptek</a>. All rights reserved.</p><span>Designed &amp; developed by Digigraptek</span><a href="#top">Back to top &#8593;</a></div></footer>;
}
