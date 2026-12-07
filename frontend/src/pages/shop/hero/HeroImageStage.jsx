import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { createCardScene } from './heroScene';
import { prefersReducedMotion, webglAvailable } from './heroSupport';

export default function HeroImageStage({ image, alt, reveal, instant }) {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const sceneRef = useRef(null);
  const revealRef = useRef(reveal);
  const instantRef = useRef(instant);
  const onScreenRef = useRef(true);
  const seenUrl = useRef('');
  const pointerRef = useRef({
    move() {},
    leave() {},
  });
  const [fallback, setFallback] = useState(prefersReducedMotion);

  useGSAP((_, contextSafe) => {
    if (fallback) return undefined;
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!canvas || !root) return undefined;

    let scene;
    try {
      scene = createCardScene(canvas);
    } catch {
      setFallback(true);
      return undefined;
    }
    sceneRef.current = scene;

    const syncLoop = () => scene.setRunning(onScreenRef.current && revealRef.current);
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.boundingClientRect.height === 0) return;
      onScreenRef.current = entry.isIntersecting;
      syncLoop();
    }, { threshold: 0.08 });
    observer.observe(root);
    syncLoop();

    pointerRef.current.move = contextSafe((event) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      const bounds = root.getBoundingClientRect();
      if (!bounds.width || !revealRef.current) return;
      const nx = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2;
      const ny = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2;
      gsap.to(scene.group.rotation, {
        y: nx * 0.16,
        x: -ny * 0.1,
        duration: 0.55,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    });
    pointerRef.current.leave = contextSafe(() => {
      gsap.to(scene.group.rotation, {
        x: 0,
        y: 0,
        duration: 0.7,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    });

    return () => {
      observer.disconnect();
      pointerRef.current.move = () => {};
      pointerRef.current.leave = () => {};
      sceneRef.current = null;
      scene.dispose();
    };
  }, { scope: rootRef, dependencies: [fallback], revertOnUpdate: true });

  useGSAP((_, contextSafe) => {
    const scene = sceneRef.current;
    if (!scene || fallback || !image) return undefined;
    const changed = Boolean(seenUrl.current && seenUrl.current !== image);
    seenUrl.current = image;
    const fadePhoto = contextSafe(() => {
      if (!revealRef.current) return;
      gsap.to(scene.photo.material, {
        opacity: 1,
        duration: instantRef.current ? 0 : 0.4,
        ease: 'power1.out',
        overwrite: 'auto',
      });
    });
    const nudgeCard = contextSafe(() => {
      if (!revealRef.current) return;
      gsap.fromTo(scene.group.rotation, { z: 0.045 }, {
        z: 0,
        duration: 0.55,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    });
    scene.loadImage(image, {
      onReady: () => {
        fadePhoto();
        if (changed) nudgeCard();
      },
      onError: () => setFallback(true),
    });
    return undefined;
  }, { scope: rootRef, dependencies: [image, fallback], revertOnUpdate: true });

  useGSAP(() => {
    const scene = sceneRef.current;
    if (!scene || fallback) return undefined;
    revealRef.current = reveal;
    instantRef.current = instant;
    const { group, photo } = scene;
    scene.setRunning(onScreenRef.current && reveal);
    if (!reveal) {
      group.scale.set(0.86, 0.86, 0.86);
      group.rotation.set(0, 0, 0);
      group.position.y = 0;
      photo.material.opacity = 0;
      return undefined;
    }

    const duration = instant ? 0 : 1.05;
    const timeline = gsap.timeline({ onUpdate: () => scene.render() });
    timeline.fromTo(group.scale, { x: 0.86, y: 0.86, z: 0.86 }, {
      x: 1,
      y: 1,
      z: 1,
      duration,
      ease: 'power3.out',
    });
    timeline.fromTo(group.rotation, { y: -0.22, x: 0.12 }, {
      y: 0,
      x: 0,
      duration,
      ease: 'power3.out',
    }, 0);
    if (photo.material.map) {
      timeline.to(photo.material, {
        opacity: 1,
        duration: Math.max(duration, 0.01),
        ease: 'power1.out',
        overwrite: 'auto',
      }, 0);
    }
    if (!instant) {
      timeline.to(group.position, {
        y: 0.05,
        duration: 2.8,
        yoyo: true,
        repeat: -1,
        ease: 'sine.inOut',
      });
    }
    return undefined;
  }, { scope: rootRef, dependencies: [reveal, instant, fallback], revertOnUpdate: true });

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      if (media.matches || !webglAvailable()) setFallback(true);
    };
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);

  return (
    <div
      ref={rootRef}
      className="absolute inset-0 bg-shop-surface-container"
      onPointerMove={fallback ? undefined : (event) => pointerRef.current.move(event)}
      onPointerLeave={fallback ? undefined : () => pointerRef.current.leave()}
    >
      {fallback ? (
        image ? (
          <img src={image} alt={alt || ''} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full bg-shop-surface-low" />
        )
      ) : (
        <>
          <canvas ref={canvasRef} className="block w-full h-full" aria-hidden="true" />
          {alt ? <p className="sr-only">{alt}</p> : null}
        </>
      )}
    </div>
  );
}
