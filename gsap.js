// p5 creates the ASCII layers in setup(), after DOMContentLoaded.
document.addEventListener('ascii-ready', () => {
  if (!window.gsap) return;
  gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
    gsap.to(document.querySelectorAll('.glitch-layer'), {
      x: () => gsap.utils.random(-0.5, 0.5),
      y: () => gsap.utils.random(-0.5, 0.5),
      duration: 2,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut'
    });
  });
});

window.addEventListener('load', () => {
  if (!window.gsap || !window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);
  const sections = gsap.utils.toArray('.section');
  const media = gsap.matchMedia();

  media.add('(prefers-reduced-motion: no-preference)', () => {
    document.body.classList.add('scroll-enabled');
    const scrollTimeline = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: '.horizontal',
        start: 'top top',
        pin: true,
        scrub: 0.35,
        snap: {
          snapTo: 1 / (sections.length - 1),
          // Settle on the nearest panel without projecting scroll momentum.
          inertia: false,
          directional: false,
          duration: { min: 0.15, max: 0.4 },
          delay: 0.4
        },
        // 100svh may be shorter than the visible viewport when mobile browser bars hide.
        // Keep the final panel reachable even if the document ends before that distance.
        end: () => 'clamp(top+=' + document.querySelector('.horizontal').clientWidth * (sections.length - 1) + ' top)',
        invalidateOnRefresh: true
      }
    });
    scrollTimeline
      .to(sections, {
        xPercent: -100 * (sections.length - 1),
        duration: sections.length - 1
      }, 0)
      // Extra leftward motion during the first transition, reversed on scroll back.
      .to('#ascii-container .wordmark', {
        xPercent: -65,
        duration: 1
      }, 0);

    // Tabbing to a panel must also bring it into the visible viewport.
    const track = document.querySelector('.horizontal');
    const revealFocusedSection = event => {
      // A tap/click must not snap the page back while the user is scrolling.
      if (!event.target.matches(':focus-visible')) return;
      const index = sections.indexOf(event.target.closest('.section'));
      if (index < 0) return;
      track.scrollLeft = 0;
      const trigger = scrollTimeline.scrollTrigger;
      trigger.getTween(true)?.kill();
      window.scrollTo({
        top: trigger.start + (trigger.end - trigger.start) * index / (sections.length - 1),
        behavior: 'instant'
      });
      ScrollTrigger.update();
      trigger.getTween()?.progress(1);
    };
    track.addEventListener('focusin', revealFocusedSection);
    return () => {
      track.removeEventListener('focusin', revealFocusedSection);
      document.body.classList.remove('scroll-enabled');
    };
  });

  document.querySelector('.brand').addEventListener('click', event => {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  document.fonts.ready.then(() => ScrollTrigger.refresh());
});
