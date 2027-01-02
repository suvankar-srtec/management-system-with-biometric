import palette from './PublicHomepageColor.module.css';
import HomepageMotion from './HomepageMotion';
import styles from './PublicHomepage.module.css';
import HomepageTimeline from './HomepageTimeline';
import {MobileShowcase, ContactSection, PublicFooter} from './PublicHomepageSections';
const steps=[
  [
    "01",
    "Open your workspace",
    "View members, attendance and collections from your admin dashboard.",
    "Admin workspace"
  ],
  [
    "02",
    "Set up branches",
    "Add locations and assign readers to the right branch.",
    "Branch setup"
  ],
  [
    "03",
    "Add your team",
    "Give managers, employees and trainers their own access.",
    "Team management"
  ],
  [
    "04",
    "Create your plans",
    "Set package names, prices and membership durations.",
    "Plan setup"
  ],
  [
    "05",
    "Register members",
    "Add members or import Excel. Member IDs are generated automatically.",
    "Member registration"
  ],
  [
    "06",
    "Connect attendance",
    "Link compatible biometric readers or use QR attendance.",
    "Devices & registration"
  ],
  [
    "07",
    "Follow check-ins",
    "See check-ins, check-outs and rejected scans.",
    "Daily attendance"
  ],
  [
    "08",
    "Manage renewals",
    "Track expiry, renew memberships and record payments.",
    "Renewals & payments"
  ],
  [
    "09",
    "Review reports",
    "Filter and export attendance and payment reports.",
    "Reports & review"
  ]
];
function Icon({type,className}){const paths={grid:<><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,scan:<><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M7 12h10"/><path d="M9 9a3 3 0 0 1 6 0m-7 6v2m4-2v3m4-3v2"/></>,people:<><circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m2-16a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 4v3"/></>,chart:<><path d="M4 3v17h17M8 15l4-5 4 2 5-7"/></>};return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[type]||paths.grid}</svg>;}
function Preview(){return <div className={styles.preview} data-workspace-preview aria-label="Illustrative membership workspace preview"><div className={styles.previewTop}><span className={styles.previewBrand}>e<span>enacsys</span></span><span className={styles.previewTag}>WORKSPACE PREVIEW</span><span className={styles.avatar}>A</span></div><div className={styles.previewBody}><aside className={styles.previewRail}>{['grid','people','scan','chart'].map(type=><Icon key={type} type={type}/>)}</aside><div className={styles.previewMain}><div className={styles.previewHeading}><div><small>A LITTLE MORE CLARITY. EVERY DAY.</small><h3>Your workspace</h3></div><span className={styles.live}><i/>All in one place</span></div><div className={styles.miniStats} data-preview-stats><div><Icon type="people"/><small>Memberships</small><strong>Organized.</strong><span>Profiles, plans &amp; renewals</span></div><div><Icon type="scan"/><small>Attendance</small><strong>Connected.</strong><span>Biometric &amp; QR check-ins</span></div></div><div className={styles.chart}><div><strong>Attendance overview</strong><span>Illustrative activity</span></div><div className={styles.bars} data-preview-bars>{[36,57,44,79,62,90,73].map((height,i)=><div key={i}><span style={{height:height+'%'}}/><small>{['M','T','W','T','F','S','S'][i]}</small></div>)}</div></div><div className={styles.previewBottom}><span><i/>Member profiles</span><span><i/>Branch access</span><span><i/>Reports</span></div></div></div><div className={styles.floatCard}><span className={styles.floatIcon}><Icon type="scan"/></span><div><strong>One smooth workflow</strong><small>From registration to check-in</small></div><span className={styles.check}>&#10003;</span></div></div>;}
export default function PublicHomepage(){return <HomepageMotion className={styles.page}>
 <header className={styles.header}><nav className={styles.nav} aria-label="Main navigation"><a className={styles.brand} href="/" aria-label="Enacsys home"><span className={styles.logo}>e<span/></span>enacsys<span className={styles.brandDot}>.</span></a><a className={styles.login} href="/login" target="_blank" rel="noopener noreferrer">Login <span aria-hidden="true">&#8599;</span></a></nav></header>
 <main className={palette.content}><section id="intro" className={styles.hero}><div className={styles.heroInner}><div className={styles.heroCopy}><span className={styles.eyebrow} data-eyebrow><i/>LESS ADMIN. MORE POSSIBILITY.</span><h1>Membership &amp; Attendance<br/>{' '}<span>Management Software</span></h1><div className={styles.actions} data-hero-actions><a href="#features">Explore Enacsys <span aria-hidden="true">&#8594;</span></a><a href="#how-it-works">See how it works <span aria-hidden="true">&#8595;</span></a></div><div className={styles.pills} data-hero-pills><span><Icon type="scan"/>Biometric &amp; QR</span><span><Icon type="people"/>Member management</span><span><Icon type="chart"/>Clear reporting</span></div></div><div className={styles.visual}><div className={styles.orbit} data-hero-orbit/><Preview/></div></div><div className={styles.heroFooter}><span>ONE WORKSPACE. EVERY STEP.</span><div>Register <b>&#8594;</b> Connect <b>&#8594;</b> Manage <b>&#8594;</b> Grow</div></div></section>
 <section id="features" className={styles.features}><div className={styles.sectionHeading} data-home-reveal><span className={styles.eyebrow} data-eyebrow>BUILT FOR YOUR EVERYDAY</span><h2>Membership, attendance and teams.<br/><span>One connected workspace.</span></h2></div><div className={styles.featureGrid}>{[["people","Membership management","Register members, import Excel and keep profiles organized."],["scan","Biometric & QR attendance","Track check-ins through compatible readers and QR passes."],["people","Employee & trainer management","Give your team individual access and assigned responsibilities."],["grid","Multi-branch management","Manage locations, teams and allocated devices together."],["chart","Plans, payments & renewals","Create packages, record collections and follow membership expiry."],["chart","Attendance & payment reports","Filter records by date and location, then export."]].map(([icon,title,text])=><article key={title} data-home-reveal><span><Icon type={icon}/></span><h3>{title}</h3><p>{text}</p></article>)}</div></section>
 <section id="how-it-works" className={styles.process} aria-labelledby="process-title"><div className={styles.timelineHeading}><span className={styles.eyebrow} data-eyebrow>THE ENACSYS WAY</span><h2 id="process-title">From setup to check-in.<br/><span>A simple workflow.</span></h2></div><HomepageTimeline><ol className={styles.timelineList}>{steps.map(([number,title,text,label],index)=><li key={number} data-timeline-step><span className={styles.timelineMarker} data-step-marker aria-hidden="true">{number}</span><article className={styles.timelineCard} data-step-card aria-labelledby={'step-title-'+number}><div className={styles.timelineCardTop} data-step-heading><small>{label}</small><Icon type={['grid','grid','people','chart','people','scan','scan','people','chart'][index]}/></div><h3 id={'step-title-'+number}>{title}</h3><p>{text}</p></article></li>)}</ol></HomepageTimeline></section>
 <section id="roles" className={styles.closing} data-home-reveal><div className={styles.closingGlow}/><div className={styles.closingCopy}><span className={styles.eyebrow} data-eyebrow>ACCESS THAT FITS YOUR TEAM</span><h2>The right access.<br/>For every role.</h2><p>Each person gets the workspace and features enabled for their role.</p></div><div className={styles.roles} data-role-list>{[['Admin','Manage your organization.'],['Managers & employees','Handle assigned daily tasks.'],['Trainers','Work with assigned members.'],['Members','Access their personal portal.']].map(([role,text],i)=><div key={role}><span>0{i+1}</span><div><strong>{role}</strong><small>{text}</small></div><span aria-hidden="true">&#8599;</span></div>)}</div></section>
 <MobileShowcase/><ContactSection/></main><PublicFooter/></HomepageMotion>;}
