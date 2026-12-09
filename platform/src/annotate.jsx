// Teacher marks on photographed pages (canvas), and image helpers for photo uploads.
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useApp } from './ui.jsx';
import { cx, clamp } from './i18n.js';

export const ANN_RED = '#C8102E';
export const ANN_GREEN = '#0F7B4A';
export function drawAnnotations(ctx, anns, w, h) {
  anns.forEach((an) => {
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (an.type === 'pen') {
      ctx.strokeStyle = ANN_RED; ctx.lineWidth = Math.max(2, w * 0.0045);
      ctx.beginPath();
      an.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h)));
      if (an.pts.length === 1) ctx.lineTo(an.pts[0][0] * w + 0.5, an.pts[0][1] * h + 0.5);
      ctx.stroke();
    } else if (an.type === 'tick') {
      const s = w * 0.055; const x = an.x * w; const y = an.y * h;
      ctx.strokeStyle = ANN_GREEN; ctx.lineWidth = Math.max(3, w * 0.008);
      ctx.beginPath(); ctx.moveTo(x - s * 0.5, y); ctx.lineTo(x - s * 0.12, y + s * 0.4); ctx.lineTo(x + s * 0.55, y - s * 0.45); ctx.stroke();
    } else if (an.type === 'cross') {
      const s = w * 0.04; const x = an.x * w; const y = an.y * h;
      ctx.strokeStyle = ANN_RED; ctx.lineWidth = Math.max(3, w * 0.007);
      ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.stroke();
    } else if (an.type === 'text') {
      const fs = Math.max(13, w * 0.032);
      ctx.font = `700 ${fs}px 'Noto Kufi Arabic', 'Segoe UI', sans-serif`;
      const rtl = /[؀-ۿ]/.test(an.text);
      ctx.direction = rtl ? 'rtl' : 'ltr'; ctx.textAlign = rtl ? 'right' : 'left'; ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(3, fs * 0.28); ctx.strokeStyle = 'rgba(255,255,255,.92)';
      ctx.strokeText(an.text, an.x * w, an.y * h); ctx.fillStyle = ANN_RED; ctx.fillText(an.text, an.x * w, an.y * h);
    }
    ctx.restore();
  });
}

export function AnnotatedPage({ src, annotations = [], editable = false, tool = 'pen', onAdd, alt, className }) {
  const { t } = useApp();
  const imgRef = useRef(null); const canRef = useRef(null); const live = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [textAt, setTextAt] = useState(null); const [textVal, setTextVal] = useState('');
  useEffect(() => {
    const img = imgRef.current; if (!img) return undefined;
    const upd = () => setSize({ w: img.clientWidth, h: img.clientHeight });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(upd) : null;
    ro?.observe(img); upd();
    return () => ro?.disconnect();
  }, [src]);
  const redraw = useCallback(() => {
    const c = canRef.current; if (!c || !size.w || !size.h) return;
    const dpr = window.devicePixelRatio || 1;
    // Check both sides: the image's height is often 0 when first measured, before it has loaded.
    const cw = Math.round(size.w * dpr); const ch = Math.round(size.h * dpr);
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, size.w, size.h);
    drawAnnotations(ctx, live.current ? [...annotations, live.current] : annotations, size.w, size.h);
  }, [annotations, size]);
  useEffect(() => { redraw(); }, [redraw]);
  const pos = (e) => { const r = canRef.current.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]; };
  const down = (e) => {
    if (!editable) return;
    e.preventDefault();
    const [x, y] = pos(e);
    if (tool === 'pen') { live.current = { type: 'pen', pts: [[x, y]] }; canRef.current.setPointerCapture(e.pointerId); redraw(); }
    else if (tool === 'tick' || tool === 'cross') onAdd({ type: tool, x, y });
    else if (tool === 'text') { setTextAt({ x, y }); setTextVal(''); }
  };
  const move = (e) => { if (!live.current) return; live.current.pts.push(pos(e)); redraw(); };
  const up = () => { if (!live.current) return; const s = live.current; live.current = null; onAdd(s); };
  const commitText = () => { if (textAt && textVal.trim()) onAdd({ type: 'text', x: textAt.x, y: textAt.y, text: textVal.trim() }); setTextAt(null); setTextVal(''); };
  return (
    <div className={cx('relative select-none', className)}>
      <img ref={imgRef} src={src} alt={alt} className="w-full h-auto block rounded-lg ring-1 ring-slate-200 bg-white" draggable={false} onLoad={() => setSize({ w: imgRef.current.clientWidth, h: imgRef.current.clientHeight })} />
      <canvas ref={canRef} aria-hidden="true" className={cx('absolute inset-0 w-full h-full rounded-lg', editable ? 'touch-none' : 'pointer-events-none')}
        style={{ cursor: editable ? (tool === 'text' ? 'text' : 'crosshair') : 'default' }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      {textAt && (
        <input autoFocus dir="auto" value={textVal} onChange={(e) => setTextVal(e.target.value)} placeholder={t('g.textPh')} aria-label={t('g.text')}
          onKeyDown={(e) => { if (e.key === 'Enter') commitText(); if (e.key === 'Escape') { setTextAt(null); setTextVal(''); } }} onBlur={commitText}
          className="absolute z-10 input !min-h-0 !py-1 !px-2 text-sm w-56 shadow-lg" style={{ left: `${Math.min(textAt.x * 100, 70)}%`, top: `${textAt.y * 100}%`, transform: 'translateY(-50%)' }} />
      )}
    </div>
  );
}


export function loadImage(src) {
  return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src; });
}
export async function downscaleImage(src, max = 1600) {
  const img = await loadImage(src);
  const w0 = img.naturalWidth || img.width; const h0 = img.naturalHeight || img.height;
  const k = Math.min(1, max / Math.max(w0, h0));
  const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
  return { src: c.toDataURL('image/jpeg', 0.86), w: c.width, h: c.height };
}
export async function rotateImage(src) {
  const img = await loadImage(src);
  const w = img.naturalWidth || img.width; const h = img.naturalHeight || img.height;
  const c = document.createElement('canvas'); c.width = h; c.height = w;
  const ctx = c.getContext('2d'); ctx.translate(h, 0); ctx.rotate(Math.PI / 2); ctx.drawImage(img, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.9);
}


