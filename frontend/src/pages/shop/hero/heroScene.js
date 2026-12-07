import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  WebGLRenderer,
} from 'three';
import gsap from 'gsap';
import { maxPixelRatio } from './heroSupport';

const RIPPLE_VERTEX = `
  varying vec2 vUv;
  uniform float uProgress;
  void main() {
    vUv = uv;
    vec3 displaced = position;
    float dist = length(uv - 0.5);
    float crest = sin(dist * 34.0 - uProgress * 18.0) * 0.12 * (1.0 - uProgress);
    displaced.z += crest * smoothstep(0.0, 0.08, uProgress);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const RIPPLE_FRAGMENT = `
  varying vec2 vUv;
  uniform float uProgress;
  void main() {
    vec2 centered = vUv - 0.5;
    float dist = length(centered);
    float radius = uProgress * 0.58;
    float ring = smoothstep(0.02, 0.0, abs(dist - radius));
    float echo = smoothstep(0.03, 0.0, abs(dist - max(radius - 0.07, 0.0)));
    float fade = exp(-dist * 3.2) * (1.0 - smoothstep(0.2, 1.0, uProgress));
    float alpha = (ring * 0.95 + echo * 0.7 + fade * 0.45) * smoothstep(0.0, 0.04, uProgress);
    alpha *= 1.0 - smoothstep(0.82, 1.2, uProgress);
    gl_FragColor = vec4(vec3(0.56, 0.78, 0.86), clamp(alpha, 0.0, 0.85));
  }
`;

function teardropGeometry() {
  const points = [];
  const steps = 28;
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    const y = (t - 0.15) * 1.35;
    const radius = Math.sin(Math.PI * t) * (0.34 - t * 0.16);
    points.push(new Vector2(Math.max(radius, 0.001), y));
  }
  return new LatheGeometry(points, 40);
}

function fitRenderer(renderer, camera, canvas) {
  const width = canvas.clientWidth || canvas.parentElement?.clientWidth || 1;
  const height = canvas.clientHeight || canvas.parentElement?.clientHeight || 1;
  camera.aspect = width / Math.max(height, 1);
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(maxPixelRatio());
  renderer.setSize(width, height, false);
}

export function disposeObject(root) {
  root.traverse((child) => {
    child.geometry?.dispose();
    const materials = child.material
      ? (Array.isArray(child.material) ? child.material : [child.material])
      : [];
    materials.forEach((material) => {
      Object.keys(material).forEach((key) => {
        const value = material[key];
        if (value?.isTexture) value.dispose();
      });
      material.dispose?.();
    });
  });
}

function releaseRenderer(renderer) {
  renderer.setAnimationLoop(null);
  renderer.dispose();
}

export function createIntroScene(canvas) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0xfbf9f4, 1);

  const scene = new Scene();
  scene.background = new Color(0xfbf9f4);
  const camera = new PerspectiveCamera(36, 1, 0.1, 20);
  camera.position.set(0, 0.15, 4.8);

  scene.add(new AmbientLight(0xfff6ee, 0.9));
  const key = new DirectionalLight(0xffffff, 1.35);
  key.position.set(2.2, 2.4, 3.2);
  scene.add(key);
  const fill = new PointLight(0xd5eef6, 8, 12);
  fill.position.set(-1.4, 0.8, 2.2);
  scene.add(fill);

  const drop = new Mesh(
    teardropGeometry(),
    new MeshStandardMaterial({
      color: 0xb9dfee,
      roughness: 0.06,
      metalness: 0.08,
      transparent: true,
      opacity: 0.92,
      side: DoubleSide,
    }),
  );
  drop.position.set(0, 0.85, 0.35);
  drop.scale.set(1.05, 1.05, 1.05);
  scene.add(drop);

  const ripple = new Mesh(
    new PlaneGeometry(5.4, 5.4, 48, 48),
    new ShaderMaterial({
      uniforms: { uProgress: { value: 0 } },
      vertexShader: RIPPLE_VERTEX,
      fragmentShader: RIPPLE_FRAGMENT,
      transparent: true,
      depthWrite: false,
    }),
  );
  ripple.position.z = 0;
  scene.add(ripple);

  const ring = new Mesh(
    new RingGeometry(0.18, 0.22, 64),
    new MeshBasicMaterial({
      color: 0x8ec8dc,
      transparent: true,
      opacity: 0,
      side: DoubleSide,
      depthWrite: false,
    }),
  );
  ring.position.z = 0.2;
  ring.scale.setScalar(0.4);
  scene.add(ring);

  let running = true;
  let disposed = false;
  const draw = () => {
    if (!running || disposed) return;
    renderer.render(scene, camera);
  };
  const resize = () => {
    if (disposed) return;
    fitRenderer(renderer, camera, canvas);
    draw();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas.parentElement || canvas);
  resize();
  requestAnimationFrame(resize);
  gsap.ticker.add(draw);

  return {
    drop,
    ripple,
    ring,
    setRunning(next) {
      if (disposed) return;
      running = next;
      if (next) draw();
    },
    render: draw,
    dispose() {
      if (disposed) return;
      disposed = true;
      running = false;
      gsap.ticker.remove(draw);
      observer.disconnect();
      renderer.setAnimationLoop(null);
      disposeObject(scene);
      releaseRenderer(renderer);
    },
  };
}

export function createCardScene(canvas) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 20);
  camera.position.set(0, 0, 4.35);

  scene.add(new AmbientLight(0xfff8f3, 0.95));
  const key = new DirectionalLight(0xffffff, 1.15);
  key.position.set(1.8, 2.2, 3.4);
  scene.add(key);
  const rim = new DirectionalLight(0xf3d2b4, 0.45);
  rim.position.set(-2.2, 0.4, 1.5);
  scene.add(rim);

  const group = new Group();
  const backing = new Mesh(
    new PlaneGeometry(2.32, 1.52),
    new MeshStandardMaterial({ color: 0xf7decd, roughness: 0.92 }),
  );
  backing.position.z = -0.06;
  const edge = new Mesh(
    new BoxGeometry(2.18, 1.38, 0.08),
    new MeshStandardMaterial({ color: 0xefe6dc, roughness: 0.7, metalness: 0.04 }),
  );
  edge.position.z = -0.02;
  const photo = new Mesh(
    new PlaneGeometry(2.04, 1.24),
    new MeshStandardMaterial({
      color: 0xe7e2da,
      roughness: 1,
      transparent: true,
      opacity: 0,
    }),
  );
  photo.position.z = 0.05;
  group.add(backing, edge, photo);
  scene.add(group);

  const loader = new TextureLoader();
  loader.setCrossOrigin('anonymous');
  let requestId = 0;
  let running = false;
  let disposed = false;

  const render = () => {
    if (!disposed) renderer.render(scene, camera);
  };
  const draw = () => {
    if (!running || disposed) return;
    render();
  };
  const resize = () => {
    if (disposed) return;
    fitRenderer(renderer, camera, canvas);
    render();
  };
  const observer = new ResizeObserver(resize);
  if (canvas.parentElement) observer.observe(canvas.parentElement);
  resize();
  requestAnimationFrame(resize);
  gsap.ticker.add(draw);

  return {
    group,
    photo,
    resize,
    setRunning(next) {
      if (disposed) return;
      running = next;
      if (next) render();
    },
    render,
    loadImage(url, { onReady, onError } = {}) {
      if (disposed || !url) return;
      const token = requestId + 1;
      requestId = token;
      loader.load(
        url,
        (texture) => {
          if (disposed || token !== requestId) {
            texture.dispose();
            return;
          }
          texture.colorSpace = SRGBColorSpace;
          texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          const previous = photo.material.map;
          photo.material.map = texture;
          photo.material.needsUpdate = true;
          if (previous && previous !== texture) previous.dispose();
          onReady?.();
          render();
        },
        undefined,
        () => {
          if (!disposed && token === requestId) onError?.();
        },
      );
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      requestId += 1;
      running = false;
      gsap.ticker.remove(draw);
      observer.disconnect();
      disposeObject(scene);
      releaseRenderer(renderer);
    },
  };
}
