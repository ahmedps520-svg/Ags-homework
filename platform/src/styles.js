// Brand colours, motion and base styles (shared with the original demo).

export const BRAND = {
  indigo: '#2C2A73',
  navy: '#201F3C',
  gold: '#F3C52D',
  goldHover: '#DCAB0B',
  slate: '#4A4966',
  bg: '#F7F7FB',
};

export const GLOBAL_CSS = `
.ags-root{font-family:'Noto Kufi Arabic','Noto Sans Arabic','Noto Sans',system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;background:${BRAND.bg};color:${BRAND.navy};line-height:1.6;-webkit-font-smoothing:antialiased;min-height:100vh}
.ags-root *:focus{outline:none}
.ags-root *:focus-visible{outline:3px solid ${BRAND.indigo};outline-offset:2px}
.ags-root .on-dark *:focus-visible,.ags-root .on-dark:focus-visible{outline-color:${BRAND.gold}}
.bg-ags-indigo{background-color:${BRAND.indigo}}.bg-ags-navy{background-color:${BRAND.navy}}.bg-ags-gold{background-color:${BRAND.gold}}
.bg-ags-indigo-50{background-color:#EEEDF8}.bg-ags-indigo-100{background-color:#DFDDF2}.bg-ags-gold-50{background-color:#FEF8E1}.bg-ags-gold-100{background-color:#FCEFB8}
.text-ags-indigo{color:${BRAND.indigo}}.text-ags-navy{color:${BRAND.navy}}.text-ags-gold{color:${BRAND.gold}}.text-ags-slate{color:${BRAND.slate}}
.border-ags-gold{border-color:${BRAND.gold}}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;font-weight:500;border-radius:.75rem;padding:.55rem 1rem;font-size:.9375rem;line-height:1.35rem;transition:background-color .15s,color .15s,box-shadow .15s,transform .1s;min-height:2.75rem;text-align:center}
.btn:active:not(:disabled){transform:translateY(1px)}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn-primary{background:${BRAND.indigo};color:#fff}.btn-primary:hover:not(:disabled){background:#23215E}
.btn-gold{background:${BRAND.gold};color:${BRAND.navy}}.btn-gold:hover:not(:disabled){background:${BRAND.goldHover}}
.btn-secondary{background:#fff;color:${BRAND.indigo};box-shadow:inset 0 0 0 1px #CFCDE6}.btn-secondary:hover:not(:disabled){background:#F3F2FA}
.btn-ghost{background:transparent;color:${BRAND.indigo}}.btn-ghost:hover:not(:disabled){background:#EEEDF8}
.btn-sm{min-height:2.25rem;padding:.35rem .75rem;font-size:.875rem;border-radius:.625rem}
.btn-lg{min-height:3.25rem;padding:.8rem 1.5rem;font-size:1.0625rem}
.btn-icon{min-height:2.5rem;min-width:2.5rem;padding:.4rem;border-radius:.625rem}
.card{background:#fff;border-radius:1rem;box-shadow:0 1px 2px rgba(32,31,60,.05),0 6px 20px -8px rgba(32,31,60,.10);border:1px solid rgba(32,31,60,.07)}
.input{width:100%;background:#fff;border:1px solid #C9C8DA;border-radius:.75rem;padding:.55rem .85rem;color:${BRAND.navy};min-height:2.75rem;font:inherit;line-height:1.5}
.input:hover{border-color:#A9A7C6}
.ags-root .input:focus-visible{outline:3px solid rgba(44,42,115,.28);outline-offset:0;border-color:${BRAND.indigo}}
.input::placeholder{color:#6B6A85}
.input-error{border-color:#BE123C!important;background:#FFF8F9}
.label{display:block;font-size:.875rem;font-weight:500;color:${BRAND.navy};margin-bottom:.35rem}
.hint{font-size:.8125rem;color:${BRAND.slate}}
.scroll-x{overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}.scroll-x::-webkit-scrollbar{display:none}
.shimmer{background:linear-gradient(90deg,#E9E9F1 25%,#F4F4F9 37%,#E9E9F1 63%);background-size:400% 100%;animation:ags-shimmer 1.2s ease infinite}
@keyframes ags-shimmer{0%{background-position:100% 50%}100%{background-position:0 50%}}
@keyframes ags-draw{to{stroke-dashoffset:0}}
.ags-draw-circle{stroke-dasharray:166;stroke-dashoffset:166;animation:ags-draw .7s cubic-bezier(.65,0,.45,1) forwards}
.ags-draw-check{stroke-dasharray:48;stroke-dashoffset:48;animation:ags-draw .4s .55s cubic-bezier(.65,0,.45,1) forwards}
@keyframes ags-pop{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.06);opacity:1}100%{transform:scale(1);opacity:1}}
.ags-pop{animation:ags-pop .5s cubic-bezier(.34,1.56,.64,1) both}
@keyframes ags-fade-up{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.ags-fade-up{animation:ags-fade-up .35s ease-out both}
@keyframes ags-star{0%{transform:scale(0) rotate(-30deg);opacity:0}60%{transform:scale(1.15) rotate(8deg);opacity:1}100%{transform:scale(1) rotate(0);opacity:1}}
.ags-star{animation:ags-star .6s cubic-bezier(.34,1.56,.64,1) both}
@keyframes ags-toast{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.ags-toast{animation:ags-toast .25s ease-out both}
@keyframes ags-flash{0%{box-shadow:0 0 0 0 rgba(243,197,45,.0)}30%{box-shadow:0 0 0 4px rgba(243,197,45,.65)}100%{box-shadow:0 0 0 0 rgba(243,197,45,0)}}
.ags-flash{animation:ags-flash 1.6s ease-out 2}
.ags-root[dir=rtl] .flip-rtl{transform:scaleX(-1)}
.tabular{font-variant-numeric:tabular-nums}
.reduce-motion *,.reduce-motion *::before,.reduce-motion *::after{animation-duration:.001ms!important;animation-delay:0ms!important;transition-duration:.001ms!important}
@media (prefers-reduced-motion:reduce){.ags-root *,.ags-root *::before,.ags-root *::after{animation-duration:.001ms!important;animation-delay:0ms!important;transition-duration:.001ms!important;scroll-behavior:auto!important}}
.ags-root input[type=range]{accent-color:${BRAND.indigo}}
.ags-root input[type=checkbox],.ags-root input[type=radio]{accent-color:${BRAND.indigo};width:1.15rem;height:1.15rem}
.touch-none{touch-action:none}
@keyframes ags-rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.ags-rise{animation:ags-rise .5s cubic-bezier(.2,.7,.2,1) both}
@keyframes ags-ring{0%{transform:scale(.55);opacity:.6}100%{transform:scale(1.7);opacity:0}}
.ags-ring{animation:ags-ring 1.2s .2s ease-out both}
@keyframes ags-spark{0%{transform:translate(0,0) scale(.2);opacity:0}25%{opacity:1}100%{transform:translate(var(--dx),var(--dy)) scale(1);opacity:0}}
.ags-spark{animation:ags-spark 1s ease-out both}
.lift{transition:transform .2s ease,box-shadow .2s ease}
.lift:hover{transform:translateY(-2px);box-shadow:0 2px 4px rgba(32,31,60,.05),0 16px 32px -14px rgba(32,31,60,.24)}
.lift:active{transform:translateY(0) scale(.995)}
.hero{position:relative;overflow:hidden;border-radius:1.5rem;color:#fff;background:linear-gradient(135deg,${BRAND.indigo} 0%,#26245F 55%,${BRAND.navy} 100%);box-shadow:0 24px 48px -26px rgba(32,31,60,.7)}
.hero-pattern{position:absolute;inset:0;opacity:.1;background-size:64px 64px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64' viewBox='0 0 64 64'%3E%3Cg fill='none' stroke='%23F3C52D' stroke-width='1.1'%3E%3Crect x='18' y='18' width='28' height='28'/%3E%3Crect x='18' y='18' width='28' height='28' transform='rotate(45 32 32)'/%3E%3Ccircle cx='32' cy='32' r='6'/%3E%3Cpath d='M0 0l10 10M64 0L54 10M0 64l10-10M64 64L54 54'/%3E%3C/g%3E%3C/svg%3E")}
.hero-glow{position:absolute;width:22rem;height:22rem;border-radius:9999px;background:radial-gradient(circle,rgba(243,197,45,.28),rgba(243,197,45,0) 70%);top:-9rem;inset-inline-end:-7rem;pointer-events:none}
`;

