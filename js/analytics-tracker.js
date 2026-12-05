import { db } from './firebase-config.js';
import { doc, setDoc, increment } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const STATS_REF = doc(db, "analytics", "stats");
const REALTIME_REF = doc(db, "analytics", "realtime");
const EVENTS_REF = doc(db, "analytics", "events_log");

function safeKey(str, fallback = 'Unknown') {
  const s = String(str || '').trim();
  if (!s) return fallback;
  return s.replace(/[./#[\]$~*]/g, '_').slice(0, 64);
}

function getSessionId() {
  try {
    let sid = sessionStorage.getItem('zb_sid');
    if (!sid) {
      sid = 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      sessionStorage.setItem('zb_sid', sid);
    }
    return sid;
  } catch {
    return 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }
}

function getClientInfo() {
  const ua = navigator.userAgent || '';
  let device = 'Desktop';
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    device = 'Tablet';
  } else if (/Mobile|iPhone|iPod|Android|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    device = 'Mobile';
  }

  let browser = 'Other';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Other';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let referrer = 'Direct';
  try {
    if (document.referrer) {
      const host = new URL(document.referrer).hostname.toLowerCase().replace(/^www\./, '');
      if (host && !host.includes('ziadbahgat.me')) {
        if (host.includes('google.')) referrer = 'Google';
        else if (host.includes('linkedin.') || host.includes('lnkd.in')) referrer = 'LinkedIn';
        else if (host.includes('instagram.') || host.includes('l.instagram.')) referrer = 'Instagram';
        else if (host.includes('tiktok.')) referrer = 'TikTok';
        else if (host.includes('github.')) referrer = 'GitHub';
        else if (host.includes('facebook.') || host.includes('fb.')) referrer = 'Facebook';
        else if (host.includes('t.co') || host.includes('twitter.') || host.includes('x.com')) referrer = 'X / Twitter';
        else referrer = host;
      }
    }
  } catch {
    referrer = 'Direct';
  }

  return { device, browser, os, referrer };
}

async function fetchGeo() {
  try {
    const cached = sessionStorage.getItem('zb_geo');
    if (cached) return JSON.parse(cached);
  } catch {}

  const fetchWithTimeout = async (url, ms = 2500) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  let geo = null;
  const d1 = await fetchWithTimeout('https://ipapi.co/json/');
  if (d1 && d1.country_name) {
    geo = {
      city: d1.city || 'Unknown',
      country: d1.country_name || 'Unknown',
      countryCode: d1.country_code || 'XX',
      lat: typeof d1.latitude === 'number' ? d1.latitude : null,
      lng: typeof d1.longitude === 'number' ? d1.longitude : null,
    };
  } else {
    const d2 = await fetchWithTimeout('https://ipwho.is/');
    if (d2 && d2.success !== false && d2.country) {
      geo = {
        city: d2.city || 'Unknown',
        country: d2.country || 'Unknown',
        countryCode: d2.country_code || 'XX',
        lat: typeof d2.latitude === 'number' ? d2.latitude : null,
        lng: typeof d2.longitude === 'number' ? d2.longitude : null,
      };
    }
  }

  if (!geo) {
    geo = { city: 'Unknown', country: 'Unknown', countryCode: 'XX', lat: null, lng: null };
  }

  try {
    sessionStorage.setItem('zb_geo', JSON.stringify(geo));
  } catch {}
  return geo;
}

function getDateKey() {
  return new Date().toISOString().slice(0, 10);
}

function getMinuteKey() {
  return new Date().toISOString().slice(0, 16);
}

let cachedGeo = null;
let cachedClient = getClientInfo();
let currentPage = 'home';

async function logRecentEvent(type, label) {
  try {
    const geo = cachedGeo || { city: 'Unknown', country: 'Unknown' };
    const id = 'e_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    await setDoc(EVENTS_REF, {
      [id]: {
        ts: Date.now(),
        type,
        label,
        page: currentPage,
        city: geo.city || 'Unknown',
        country: geo.country || 'Unknown',
        device: cachedClient.device,
        browser: cachedClient.browser,
        referrer: cachedClient.referrer,
      }
    }, { merge: true });
  } catch (e) {
    console.warn('Event log error:', e);
  }
}

export async function trackEvent(eventName, labelOverride = null) {
  // Also send to Google Analytics 4 (gtag.js) if loaded
  try {
    if (typeof window.gtag === 'function') {
      if (eventName === 'cvDownloads') {
        window.gtag('event', 'cv_download', { event_category: 'engagement', event_label: 'CV PDF' });
      } else if (eventName === 'linkedinPostClicks') {
        window.gtag('event', 'linkedin_post_click', { event_category: 'engagement' });
      } else if (eventName.startsWith('contact_')) {
        // Send each contact as its own separate GA4 event (e.g. contact_linkedin, contact_email, contact_phone)
        window.gtag('event', eventName, {
          event_category: 'contact',
          event_label: labelOverride || eventName
        });
      }
    }
  } catch {}

  try {
    const dateKey = getDateKey();
    const payload = { [eventName]: increment(1) };

    if (eventName === 'cvDownloads') {
      payload.daily = { [dateKey]: { cvDownloads: increment(1) } };
    } else if (eventName === 'totalContactClicks') {
      payload.daily = { [dateKey]: { contactClicks: increment(1) } };
    }

    await setDoc(STATS_REF, payload, { merge: true });

    if (eventName !== 'totalContactClicks') {
      const label = labelOverride || eventName;
      logRecentEvent(eventName, label);
    }
  } catch (e) {
    console.warn('Track event error:', e);
  }
}

export async function trackPageView(pageName = 'home') {
  currentPage = pageName;
  cachedClient = getClientInfo();
  const sid = getSessionId();
  const dateKey = getDateKey();
  const minKey = getMinuteKey();

  try {
    const statsPayload = {
      pageViews: increment(1),
      pages: { [safeKey(pageName)]: increment(1) },
      devices: { [safeKey(cachedClient.device)]: increment(1) },
      browsers: { [safeKey(cachedClient.browser)]: increment(1) },
      os: { [safeKey(cachedClient.os)]: increment(1) },
      referrers: { [safeKey(cachedClient.referrer)]: increment(1) },
      daily: { [dateKey]: { views: increment(1) } },
    };
    if (pageName === 'snaps') {
      statsPayload.snapsViews = increment(1);
    }
    await setDoc(STATS_REF, statsPayload, { merge: true });
  } catch (e) {
    console.warn('PageView stats error:', e);
  }

  // Defer GeoIP + Realtime session update slightly so critical rendering is unaffected
  setTimeout(async () => {
    try {
      const geo = await fetchGeo();
      cachedGeo = geo;
      const cityLabel = geo.city && geo.country && geo.city !== 'Unknown'
        ? `${geo.city}, ${geo.country}`
        : geo.country || 'Unknown';

      const statsGeo = {
        countries: { [safeKey(geo.country)]: increment(1) },
        cities: { [safeKey(cityLabel)]: increment(1) },
      };
      await setDoc(STATS_REF, statsGeo, { merge: true });

      const now = Date.now();
      const rtPayload = {
        sessions: {
          [sid]: {
            lastSeen: now,
            city: geo.city,
            country: geo.country,
            countryCode: geo.countryCode,
            lat: geo.lat,
            lng: geo.lng,
            device: cachedClient.device,
            browser: cachedClient.browser,
            os: cachedClient.os,
            referrer: cachedClient.referrer,
            page: pageName,
          }
        },
        minuteBuckets: {
          [minKey]: increment(1)
        }
      };

      if (typeof geo.lat === 'number' && typeof geo.lng === 'number') {
        rtPayload.cityCoords = {
          [safeKey(cityLabel)]: {
            city: geo.city,
            country: geo.country,
            countryCode: geo.countryCode,
            lat: geo.lat,
            lng: geo.lng,
            count: increment(1),
          }
        };
      }

      await setDoc(REALTIME_REF, rtPayload, { merge: true });
      logRecentEvent('pageView', pageName === 'snaps' ? 'Visited Snaps Feed' : 'Visited Home Page');

      // Lightweight heartbeat every 60s while tab is active
      setInterval(async () => {
        if (document.visibilityState !== 'visible') return;
        try {
          await setDoc(REALTIME_REF, {
            sessions: { [sid]: { lastSeen: Date.now(), page: currentPage } }
          }, { merge: true });
        } catch {}
      }, 60000);
    } catch (e) {
      console.warn('Realtime geo error:', e);
    }
  }, 900);
}
