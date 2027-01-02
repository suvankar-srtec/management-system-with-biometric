import PublicContactForm from './PublicContactForm';
import styles from './PublicHomepage.module.css';

function Phone({dashboard = false}) {
  return <div className={`${styles.showcasePhone} ${dashboard ? styles.phoneFront : styles.phoneBack}`}>
    <div className={styles.phoneNotch}/>
    <div className={styles.phoneScreen}>
      <div className={styles.phoneStatus}><span>9:41</span><span aria-hidden="true">••• ▰</span></div>
      <div className={styles.phoneHeader} data-phone-header><span>enacsys.</span><span aria-hidden="true">☰</span></div>
      <div className={styles.phoneContent}>
        <span className={styles.phoneEyebrow}>WORKSPACE PREVIEW</span>
        <strong className={styles.phoneTitle}>{dashboard ? 'Your day, at a glance.' : 'People come first.'}</strong>
        {dashboard ? <>
          <div className={styles.phoneTiles} data-phone-tiles><div><span>Memberships</span><b>Organized</b></div><div><span>Attendance</span><b>Connected</b></div></div>
          <div className={styles.phoneChart} data-phone-chart><strong>Attendance overview</strong><div>{[40,65,48,82,60,95,72].map((height,i)=><span key={i} style={{height: height + '%'}}/>)}</div><small>Illustrative activity</small></div>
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
  return <section id="mobile-workspace" className={styles.mobileSection} aria-labelledby="mobile-title">
    <div className={styles.mobileInner}>
      <div className={styles.phones} data-home-reveal role="img" aria-label="Illustrative mobile workspace showing a member profile and attendance dashboard"><div aria-hidden="true"><Phone/><Phone dashboard/></div></div>
      <div className={styles.mobileCopy} data-home-reveal><span className={styles.eyebrow} data-eyebrow>YOUR WORKSPACE, ANYWHERE</span><h2 id="mobile-title">Big picture.<br/><span>Smaller screen.</span></h2><p>Access members, attendance and reports from your phone, tablet or desktop.</p><a href="/login" target="_blank" rel="noopener noreferrer">Open your workspace <span aria-hidden="true">&#8599;</span></a></div>
    </div>
  </section>;
}

export function ContactSection() {
  return <section id="contact" className={styles.contactSection} data-home-reveal aria-labelledby="contact-title"><div className={styles.contactInner}><span className={styles.contactEyebrow} data-contact-eyebrow>LET’S TALK</span><h2 id="contact-title">Find your fit with Enacsys.</h2><PublicContactForm/></div></section>;
}

function FooterIcon({type}) {
  const paths={
    grid:<><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
    workflow:<><circle cx="5" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 5h7a5 5 0 0 1 0 10H9a4 4 0 0 0 0 8m5-4h3"/></>,
    message:<path d="M21 11a8 8 0 0 1-8 8H7l-5 3 2-6a8 8 0 0 1-1-5 9 9 0 0 1 18 0Z"/>,
    login:<><path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5M3 12h12m-4-4 4 4-4 4"/></>,
    people:<><circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m2-16a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 4v3"/></>,
    scan:<><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M7 12h10"/><path d="M9 9a3 3 0 0 1 6 0m-7 6v2m4-2v3m4-3v2"/></>,
    payment:<><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/></>,
    branch:<><rect x="8" y="2" width="8" height="5" rx="1"/><rect x="2" y="17" width="7" height="5" rx="1"/><rect x="15" y="17" width="7" height="5" rx="1"/><path d="M12 7v5M5.5 17v-5h13v5"/></>,
    mail:<><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m3 6 9 7 9-7"/></>,
    phone:<path d="m7 3 3 5-3 3a15 15 0 0 0 6 6l3-3 5 3c0 3-2 5-5 4A22 22 0 0 1 3 8C2 5 4 3 7 3Z"/>,
    globe:<><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/></>,
    building:<><rect x="4" y="3" width="16" height="19" rx="2"/><path d="M8 7h1m6 0h1M8 11h1m6 0h1M8 15h1m6 0h1M10 22v-4h4v4"/></>,
    code:<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>
  };
  return <svg className={styles.footerIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[type]||paths.grid}</svg>;
}
function FooterItem({icon,children,href,...props}) {
  const Tag=href?'a':'p';
  return <Tag {...(href?{href}:{})} {...props} className={styles.footerItem}><FooterIcon type={icon}/><span>{children}</span></Tag>;
}
export function PublicFooter() {
  return <footer className={styles.siteFooter}><div className={styles.footerColumns}>
    <div className={styles.footerIntro}><a href="/" className={styles.footerWordmark}>enacsys<span>.</span></a><p>Membership, attendance and teams. Connected.</p><FooterItem icon="building" href="https://www.digigraptek.com/" target="_blank" rel="noopener noreferrer">A solution by Digigraptek &#8599;</FooterItem></div>
    <div><h2>Explore Enacsys</h2><FooterItem icon="grid" href="#features">Features</FooterItem><FooterItem icon="workflow" href="#how-it-works">How it works</FooterItem><FooterItem icon="message" href="#contact">Contact us</FooterItem><FooterItem icon="login" href="/login" target="_blank" rel="noopener noreferrer">Login &#8599;</FooterItem></div>
    <div><h2>One workspace</h2><FooterItem icon="people">Member management</FooterItem><FooterItem icon="scan">Biometric &amp; QR attendance</FooterItem><FooterItem icon="payment">Plans, payments &amp; renewals</FooterItem><FooterItem icon="branch">Branches, teams &amp; reports</FooterItem></div>
    <div className={styles.footerContact}><h2>Get in touch</h2><FooterItem icon="mail" href="mailto:info@digigraptek.com">info@digigraptek.com</FooterItem><FooterItem icon="phone" href="tel:+919230965297">+91 92309 65297</FooterItem><FooterItem icon="globe" href="https://www.digigraptek.com/" target="_blank" rel="noopener noreferrer">www.digigraptek.com &#8599;</FooterItem></div>
  </div><div className={styles.footerBottom}><p>&copy; {new Date().getFullYear()} <a href="https://www.digigraptek.com/" target="_blank" rel="noopener noreferrer">Digigraptek</a>. All rights reserved.</p><span className={styles.footerCredit}><FooterIcon type="code"/>Designed &amp; developed by Digigraptek</span></div></footer>;
}
