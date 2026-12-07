export const INTRO_STORAGE_KEY = 'shutabug-hero-intro';

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

let webglSupported;

export function webglAvailable() {
  if (webglSupported !== undefined) return webglSupported;
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    webglSupported = Boolean(gl);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return webglSupported;
  } catch {
    webglSupported = false;
    return false;
  }
}

export function readIntroSeen() {
  try {
    return sessionStorage.getItem(INTRO_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeIntroSeen() {
  try {
    sessionStorage.setItem(INTRO_STORAGE_KEY, '1');
  } catch {
    /* sessionStorage can throw in private mode */
  }
}

export function clearIntroSeen() {
  try {
    sessionStorage.removeItem(INTRO_STORAGE_KEY);
  } catch {
    /* sessionStorage can throw in private mode */
  }
}

export function maxPixelRatio() {
  if (typeof window === 'undefined') return 1;
  return Math.min(window.devicePixelRatio || 1, 2);
}

export function introShouldPlay() {
  return webglAvailable() && !prefersReducedMotion() && !readIntroSeen();
}
