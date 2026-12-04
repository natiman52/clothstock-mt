import { useCallback, useEffect, useRef } from 'react';

const MIN_LEN = 6;
const BURST_MS = 70;
const IDLE_MS = 160;

function cleanCode(value) {
  return String(value || '').replace(/[^0-9A-Za-z]/g, '');
}

export default function useBarcodeScan({ enabled = true, onScan } = {}) {
  const bufferRef = useRef('');
  const lastKeyRef = useRef(0);
  const burstRef = useRef(0);
  const idleRef = useRef(null);
  const onScanRef = useRef(onScan);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  const emit = useCallback((raw) => {
    const code = cleanCode(raw);
    if (code.length < MIN_LEN) return;
    onScanRef.current?.(code);
  }, []);

  const clearIdle = useCallback(() => {
    if (idleRef.current) {
      window.clearTimeout(idleRef.current);
      idleRef.current = null;
    }
  }, []);

  const flushBuffer = useCallback(() => {
    clearIdle();
    const code = bufferRef.current;
    bufferRef.current = '';
    burstRef.current = 0;
    emit(code);
  }, [clearIdle, emit]);

  useEffect(() => {
    if (!enabled) return undefined;

    function onKeyDown(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      const tag = target?.tagName;
      const inField = tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable;
      const isScanBox = Boolean(target?.dataset?.scanCatcher);
      const isBarcodeCell = Boolean(target?.dataset?.barcodeField);

      if (event.key === 'Enter' || event.key === 'Tab') {
        const buffered = cleanCode(bufferRef.current);
        const fieldValue = inField ? cleanCode(target.value) : '';
        const code = buffered.length >= MIN_LEN ? buffered : fieldValue;
        bufferRef.current = '';
        burstRef.current = 0;
        clearIdle();
        if (code.length >= MIN_LEN) {
          event.preventDefault();
          emit(code);
        }
        return;
      }

      if (event.key.length !== 1) return;

      const now = Date.now();
      const gap = now - lastKeyRef.current;
      lastKeyRef.current = now;

      if (inField && !isScanBox && !isBarcodeCell && gap > BURST_MS && burstRef.current === 0) {
        bufferRef.current = '';
        return;
      }

      if (gap > 140) {
        bufferRef.current = event.key;
        burstRef.current = 1;
      } else {
        bufferRef.current += event.key;
        burstRef.current += 1;
      }

      if (!isBarcodeCell && !isScanBox && burstRef.current >= 3) {
        event.preventDefault();
      }

      clearIdle();
      idleRef.current = window.setTimeout(flushBuffer, IDLE_MS);
    }

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      clearIdle();
    };
  }, [clearIdle, emit, enabled, flushBuffer]);
}
