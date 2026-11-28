import React, { useEffect, useRef } from 'react';
import { ExternalLink } from 'lucide-react';
import type { AdPlacement, Advertisement } from '../types/lioncinema';
import { recordAdEvent } from '../lib/firestoreService';

interface AdSlotProps {
  placement: AdPlacement;
  ads: Advertisement[];
  adsEnabled: boolean;
  adConsentGranted: boolean;
  className?: string;
}

function isWithinSchedule(ad: Advertisement): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (ad.startDate && today < ad.startDate) return false;
  if (ad.endDate && today > ad.endDate) return false;
  return true;
}

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  if (url.startsWith('#') || url.startsWith('/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function AdSlot({
  placement,
  ads,
  adsEnabled,
  adConsentGranted,
  className = '',
}: AdSlotProps) {
  const impressionSentRef = useRef<string | null>(null);

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const matchingAd = ads.find((ad) => {
    if (!ad.active || ad.placement !== placement) return false;
    if (!isWithinSchedule(ad)) return false;
    if (ad.deviceTarget === 'desktop' && isMobile) return false;
    if (ad.deviceTarget === 'mobile' && !isMobile) return false;
    return true;
  });

  useEffect(() => {
    if (!adsEnabled || !adConsentGranted || !matchingAd) return;
    if (impressionSentRef.current === matchingAd.id) return;
    impressionSentRef.current = matchingAd.id;
    recordAdEvent({
      adId: matchingAd.id,
      eventType: 'impression',
      placement,
    }).catch(() => {});
  }, [adsEnabled, adConsentGranted, matchingAd, placement]);

  if (!adsEnabled || !adConsentGranted || !matchingAd) {
    return null;
  }

  const handleClick = () => {
    recordAdEvent({
      adId: matchingAd.id,
      eventType: 'click',
      placement,
    }).catch(() => {});
  };

  if (
    (matchingAd.format === 'html5_creative' ||
      matchingAd.format === 'ad_tag' ||
      matchingAd.format === 'adsense' ||
      matchingAd.format === 'ad_manager') &&
    matchingAd.htmlContent
  ) {
    return (
      <div className={`w-full overflow-hidden rounded-lg border border-white/10 bg-[#151515] ${className}`}>
        <div className="flex items-center justify-between px-3 py-1 border-b border-white/5 text-[11px] text-[#A8A8A8]">
          <span>Sponsored · {matchingAd.advertiserName}</span>
          <span>{matchingAd.dimensions || 'Responsive'}</span>
        </div>
        <iframe
          title={matchingAd.title}
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          srcDoc={`<!doctype html><html><body style="margin:0;background:#151515;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:80px;">${matchingAd.htmlContent}</body></html>`}
          className="w-full h-24 border-0"
        />
      </div>
    );
  }

  const targetHref = isSafeHttpUrl(matchingAd.destinationUrl) ? matchingAd.destinationUrl! : '#legal/licensing';
  const isInternalHash = targetHref.startsWith('#');

  return (
    <a
      href={targetHref}
      target={isInternalHash ? undefined : '_blank'}
      rel={isInternalHash ? undefined : 'noopener noreferrer sponsored'}
      onClick={handleClick}
      className={`group block w-full rounded-lg border border-white/10 bg-[#151515] hover:border-white/25 transition-colors overflow-hidden ${className}`}
    >
      {matchingAd.imageUrl && isSafeHttpUrl(matchingAd.imageUrl) ? (
        <div className="relative">
          <img
            src={matchingAd.imageUrl}
            alt={matchingAd.title}
            referrerPolicy="no-referrer"
            className="w-full max-h-28 object-cover"
          />
          <span className="absolute top-2 right-2 text-[11px] bg-black/75 text-[#A8A8A8] px-2 py-0.5 rounded">
            Sponsored · {matchingAd.advertiserName}
          </span>
        </div>
      ) : (
        <div className="px-4 py-3 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-[#A8A8A8]">
              Sponsored · {matchingAd.advertiserName}
            </p>
            <p className="text-sm font-medium text-white truncate group-hover:text-[#E50914] transition-colors">
              {matchingAd.title}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-[#1C1C1C] border border-white/10 px-3 py-1.5 rounded-md whitespace-nowrap shrink-0">
            Learn More <ExternalLink className="w-3.5 h-3.5" />
          </span>
        </div>
      )}
    </a>
  );
}
