import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { createIntroScene } from './heroScene';

function paintMask(node, radius) {
  const mask = `radial-gradient(circle at 50% 46%, transparent ${radius}%, #000 ${radius + 10}%)`;
  node.style.maskImage = mask;
  node.style.webkitMaskImage = mask;
}

export default function WaterDropIntro({ onReveal, onDone }) {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const onRevealRef = useRef(onReveal);
  const onDoneRef = useRef(onDone);
  const skipRef = useRef(() => {});

  useGSAP((_, contextSafe) => {
    const canvas = canvasRef.current;
    const veil = rootRef.current;
    if (!canvas || !veil) return undefined;

    let scene;
    try {
      scene = createIntroScene(canvas);
    } catch {
      onDoneRef.current?.();
      return undefined;
    }

    let revealed = false;
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      onRevealRef.current?.();
    };

    const timeline = gsap.timeline({
      onComplete: () => onDoneRef.current?.(),
      onUpdate: () => scene.render(),
    });

    timeline.fromTo(scene.drop.position, { y: 0.85 }, {
      y: 0.02,
      duration: 1.05,
      ease: 'power3.in',
    });
    timeline.to(scene.drop.scale, {
      x: 1.15,
      y: 0.22,
      z: 1.15,
      duration: 0.16,
      ease: 'power2.out',
    });
    timeline.to(scene.drop.material, { opacity: 0, duration: 0.22 }, '<');
    timeline.to(scene.ring.material, { opacity: 0.75, duration: 0.08 }, '<');
    timeline.to(scene.ring.scale, { x: 7, y: 7, z: 1, duration: 0.9, ease: 'power2.out' }, '<');
    timeline.to(scene.ring.material, { opacity: 0, duration: 0.7, ease: 'power1.out' }, '<0.15');
    timeline.to(scene.ripple.material.uniforms.uProgress, {
      value: 1,
      duration: 1.2,
      ease: 'power2.inOut',
    }, '<');

    const hole = { radius: 0 };
    timeline.to(hole, {
      radius: 130,
      duration: 1.2,
      ease: 'power2.inOut',
      onStart: reveal,
      onUpdate: () => paintMask(veil, hole.radius),
    }, '<');

    const skip = contextSafe(() => {
      reveal();
      timeline.progress(1);
    });
    skipRef.current = skip;
    const onKey = (event) => {
      if (event.key === 'Escape') skip();
    };
    const startY = window.scrollY;
    const onScroll = () => {
      if (Math.abs(window.scrollY - startY) > 4) skip();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', skip, { passive: true });
    window.addEventListener('touchmove', skip, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', skip);
      window.removeEventListener('touchmove', skip);
      window.removeEventListener('scroll', onScroll);
      skipRef.current = () => {};
      scene.dispose();
    };
  }, { scope: rootRef });

  return (
    <>
      <div ref={rootRef} className="fixed inset-0 z-50 bg-shop-surface overflow-hidden">
        <canvas ref={canvasRef} className="block w-full h-full" aria-hidden="true" />
      </div>
      <button
        type="button"
        onClick={() => skipRef.current()}
        className="fixed top-3 right-3 z-[60] px-3 py-1.5 rounded-full bg-shop-surface-lowest/90 text-shop-on-surface border border-shop-outline-variant shop-label text-[12px] hover:bg-shop-surface-low"
      >
        Skip intro
      </button>
    </>
  );
}
