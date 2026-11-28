import React, { useEffect, useRef, useState } from 'react';

interface AdUnitProps {
  slotKey: string;
  className?: string;
}

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

export const ADSENSE_CLIENT_ID = 'ca-pub-4696915371021515';

export const AdUnit: React.FC<AdUnitProps> = ({ slotKey, className = '' }) => {
  const insRef = useRef<HTMLModElement | null>(null);
  const pushedRef = useRef(false);
  const [unfilled, setUnfilled] = useState(false);

  useEffect(() => {
    pushedRef.current = false;
    setUnfilled(false);

    const el = insRef.current;
    if (!el || typeof window === 'undefined') return;

    const tryPushAd = () => {
      if (pushedRef.current || !insRef.current) return false;
      const width = insRef.current.getBoundingClientRect().width;
      if (width <= 0) return false;

      if (insRef.current.getAttribute('data-adsbygoogle-status')) {
        pushedRef.current = true;
        return true;
      }

      try {
        pushedRef.current = true;
        window.adsbygoogle = window.adsbygoogle || [];
        window.adsbygoogle.push({});
        return true;
      } catch {
        pushedRef.current = false;
        return false;
      }
    };

    const statusObserver = new MutationObserver(() => {
      if (!insRef.current) return;
      const adStatus = insRef.current.getAttribute('data-ad-status');
      if (adStatus === 'unfilled') {
        setUnfilled(true);
      } else if (adStatus === 'filled') {
        setUnfilled(false);
      }
    });
    statusObserver.observe(el, { attributes: true, attributeFilter: ['data-ad-status'] });

    let rafId = 0;
    let resizeObserver: ResizeObserver | null = null;

    rafId = window.requestAnimationFrame(() => {
      if (!tryPushAd() && typeof ResizeObserver !== 'undefined' && insRef.current) {
        resizeObserver = new ResizeObserver(() => {
          if (tryPushAd() && resizeObserver) {
            resizeObserver.disconnect();
            resizeObserver = null;
          }
        });
        resizeObserver.observe(insRef.current);
      }
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      statusObserver.disconnect();
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, [slotKey]);

  if (unfilled) {
    return null;
  }

  return (
    <aside
      aria-label="Advertisement"
      className={`w-full min-w-0 max-w-full overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 px-2 sm:px-4 py-2.5 ${className}`}
    >
      <div className="text-[10px] font-medium uppercase tracking-widest text-slate-400 dark:text-slate-500 text-center mb-1">
        Advertisement
      </div>
      <div className="w-full min-w-0 max-w-full overflow-hidden">
        <ins
          key={slotKey}
          ref={insRef}
          className="adsbygoogle block w-full min-w-0 max-w-full min-h-[90px] sm:min-h-[100px]"
          style={{ display: 'block', width: '100%' }}
          data-ad-client={ADSENSE_CLIENT_ID}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    </aside>
  );
};
