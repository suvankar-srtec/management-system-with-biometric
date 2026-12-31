'use client';

import {useEffect, useRef} from 'react';
import styles from './PublicHomepage.module.css';

// The step content is server-rendered. JavaScript only enhances its presentation.
export default function HomepageTimeline({children}) {
  const root = useRef(null);
  useEffect(() => {
    const timeline = root.current;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let observer;
    let frame = 0;
    function update() {
      frame = 0;
      const bounds = timeline.getBoundingClientRect();
      const progress = Math.min(1, Math.max(0, (window.innerHeight * 0.7 - bounds.top - 32) / Math.max(1, bounds.height - 64)));
      timeline.style.setProperty('--timeline-progress', String(progress));
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    function setup() {
      observer?.disconnect();
      delete timeline.dataset.animate;
      if (!motion.matches && 'IntersectionObserver' in window) {
        observer = new IntersectionObserver(entries => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.dataset.visible = 'true';
            observer.unobserve(entry.target);
          }
        }, {threshold: 0, rootMargin: '0px 0px -48px 0px'});
        const items = timeline.querySelectorAll('[data-timeline-step]');
        // Steps already above the viewport remain visible when opening an anchor.
        for (const item of items) {
          if (item.getBoundingClientRect().top < window.innerHeight) item.dataset.visible = 'true';
          observer.observe(item);
        }
        timeline.dataset.animate = 'true';
      }
      schedule();
    }
    setup();
    window.addEventListener('scroll', schedule, {passive: true});
    window.addEventListener('resize', schedule);
    motion.addEventListener('change', setup);
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      motion.removeEventListener('change', setup);
    };
  }, []);
  return <div ref={root} className={styles.timeline}>
    <span className={styles.timelineTrack} aria-hidden="true"><span/></span>
    {children}
  </div>;
}
