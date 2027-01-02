'use client';

import {useEffect, useRef} from 'react';
import styles from './PublicHomepage.module.css';

// The step content is server-rendered. JavaScript only enhances its presentation.
export default function HomepageTimeline({children}) {
  const root = useRef(null);
  useEffect(() => {
    const timeline = root.current;
    const items = timeline.querySelectorAll('[data-timeline-step]');
    const firstMarker = items[0]?.firstElementChild;
    const lastMarker = items[items.length - 1]?.firstElementChild;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let observer;
    let frame = 0;
    function update() {
      frame = 0;
      const bounds = timeline.getBoundingClientRect();
      const first = firstMarker?.getBoundingClientRect();
      const last = lastMarker?.getBoundingClientRect();
      const start = first ? first.top + first.height / 2 - bounds.top : 32;
      const end = last ? last.top + last.height / 2 - bounds.top : bounds.height - 32;
      const length = Math.max(1, end - start);
      timeline.style.setProperty('--timeline-start', start + 'px');
      timeline.style.setProperty('--timeline-length', length + 'px');
      const progress = Math.min(1, Math.max(0, (window.innerHeight * 0.7 - bounds.top - start) / length));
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
    const resize = new ResizeObserver(schedule);
    resize.observe(timeline);
    window.addEventListener('scroll', schedule, {passive: true});
    window.addEventListener('resize', schedule);
    motion.addEventListener('change', setup);
    return () => {
      observer?.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      motion.removeEventListener('change', setup);
    };
  }, []);
  return <div ref={root} className={styles.timeline}>
    <span className={styles.timelineTrack} data-timeline-track aria-hidden="true"><span/></span>
    {children}
  </div>;
}
