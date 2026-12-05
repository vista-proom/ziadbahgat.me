/**
 * Google Apps Script Web App — GA4 Data API Bridge for ziadbahgat.me/admin/
 *
 * Setup:
 * 1. Go to https://script.google.com -> New Project.
 * 2. Paste this entire file into Code.gs and save.
 * 3. In the left sidebar, click "+" next to Services -> add "Google Analytics Data API" (Identifier: AnalyticsData).
 * 4. Click Deploy -> New deployment -> Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy the Web App URL (https://script.google.com/macros/s/.../exec) and paste it into your Admin Panel.
 */

const GA4_PROPERTY_ID = 'properties/542862264';
const FIREBASE_API_KEY = 'AIzaSyBytCsW1ZF8wNZGuhcgQ25K4KdnVQL18HA';

function verifyFirebaseUser(idToken) {
  if (!idToken) return false;
  try {
    const res = UrlFetchApp.fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ idToken }),
        muteHttpExceptions: true
      }
    );
    if (res.getResponseCode() !== 200) return false;
    const data = JSON.parse(res.getContentText());
    return !!(data.users && data.users.length > 0 && data.users[0].email);
  } catch (e) {
    return false;
  }
}

function geocodeCity(city, country) {
  const label = city && city !== '(not set)' ? `${city}, ${country}` : country;
  if (!label || label === '(not set)') return null;

  const cache = CacheService.getScriptCache();
  const cacheKey = 'geo_' + Utilities.base64EncodeWebSafe(label).slice(0, 60);
  const cached = cache.get(cacheKey);
  if (cached) {
    try { return JSON.parse(cached); } catch (e) {}
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(label)}`;
    const res = UrlFetchApp.fetch(url, {
      headers: { 'User-Agent': 'ziadbahgat-me-ga4-admin/1.0' },
      muteHttpExceptions: true
    });
    if (res.getResponseCode() === 200) {
      const arr = JSON.parse(res.getContentText());
      if (arr && arr.length > 0) {
        const coords = { lat: parseFloat(arr[0].lat), lng: parseFloat(arr[0].lon) };
        cache.put(cacheKey, JSON.stringify(coords), 21600); // 6 hours
        return coords;
      }
    }
  } catch (e) {}
  return null;
}

function runGaReport(dimensions, metrics, startDate, endDate, limit) {
  const req = AnalyticsData.newRunReportRequest();
  req.dateRanges = [{ startDate: startDate || '30daysAgo', endDate: endDate || 'today' }];
  req.dimensions = (dimensions || []).map(name => ({ name }));
  req.metrics = (metrics || []).map(name => ({ name }));
  if (limit) req.limit = limit;
  const res = AnalyticsData.Properties.runReport(req, GA4_PROPERTY_ID);
  return (res.rows || []).map(r => ({
    dims: (r.dimensionValues || []).map(d => d.value),
    mets: (r.metricValues || []).map(m => Number(m.value || 0))
  }));
}

function runGaRealtime(dimensions, metrics) {
  const req = AnalyticsData.newRunRealtimeReportRequest();
  req.dimensions = (dimensions || []).map(name => ({ name }));
  req.metrics = (metrics || []).map(name => ({ name }));
  const res = AnalyticsData.Properties.runRealtimeReport(req, GA4_PROPERTY_ID);
  return (res.rows || []).map(r => ({
    dims: (r.dimensionValues || []).map(d => d.value),
    mets: (r.metricValues || []).map(m => Number(m.value || 0))
  }));
}

function doGet(e) {
  const idToken = e && e.parameter ? e.parameter.idToken : '';
  if (!verifyFirebaseUser(idToken)) {
    return ContentService
      .createTextOutput(JSON.stringify({ error: 'Unauthorized: invalid or missing Firebase admin token.' }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  try {
    // 1. Realtime: active users by minutesAgo, city/country, devices, and events
    const rtMinutes = runGaRealtime(['minutesAgo'], ['activeUsers']);
    const rtGeoRows = runGaRealtime(['city', 'country'], ['activeUsers']);
    const rtDeviceRows = runGaRealtime(['deviceCategory'], ['activeUsers']);
    const rtEventRows = runGaRealtime(['eventName'], ['eventCount']);
    const rtTotalsRows = runGaRealtime([], ['screenPageViews', 'activeUsers']);

    const minuteBuckets = {};
    let active30 = 0;
    let active5 = 0;
    rtMinutes.forEach(r => {
      const m = parseInt(r.dims[0], 10);
      const val = r.mets[0] || 0;
      if (!isNaN(m) && m >= 0 && m < 30) {
        minuteBuckets[m] = (minuteBuckets[m] || 0) + val;
        active30 += val;
        if (m < 5) active5 += val;
      }
    });

    const realtimePoints = rtGeoRows.slice(0, 20).map(r => {
      const city = r.dims[0] === '(not set)' ? 'Unknown' : r.dims[0];
      const country = r.dims[1] === '(not set)' ? 'Unknown' : r.dims[1];
      const coords = geocodeCity(city, country);
      return {
        city,
        country,
        count: r.mets[0] || 0,
        lat: coords ? coords.lat : null,
        lng: coords ? coords.lng : null
      };
    });

    // 2. Historical (Last 30 days)
    const totalsRows = runGaReport([], ['screenPageViews', 'activeUsers', 'sessions'], '30daysAgo', 'today');
    const rtPageViews = rtTotalsRows[0] ? rtTotalsRows[0].mets[0] : 0;
    const rtActiveUsers = rtTotalsRows[0] ? rtTotalsRows[0].mets[1] : active30;
    const totalPageViews = Math.max(totalsRows[0] ? totalsRows[0].mets[0] : 0, rtPageViews);
    const totalUsers = Math.max(totalsRows[0] ? totalsRows[0].mets[1] : 0, rtActiveUsers);
    const totalSessions = Math.max(totalsRows[0] ? totalsRows[0].mets[2] : 0, rtActiveUsers);

    const dailyRows = runGaReport(['date'], ['screenPageViews', 'activeUsers'], '14daysAgo', 'today');
    const daily = {};
    dailyRows.forEach(r => {
      const raw = r.dims[0]; // YYYYMMDD
      const iso = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
      daily[iso] = { views: r.mets[0], users: r.mets[1] };
    });

    const eventRows = runGaReport(['eventName'], ['eventCount'], '30daysAgo', 'today', 100);
    const events = {};
    eventRows.forEach(r => { events[r.dims[0]] = r.mets[0]; });
    // Merge Realtime event counts immediately so new clicks show up within seconds
    rtEventRows.forEach(r => {
      const name = r.dims[0];
      const cnt = r.mets[0] || 0;
      events[name] = Math.max(events[name] || 0, cnt);
    });

    let contactChannels = {};
    Object.keys(events).forEach(evName => {
      if (evName.startsWith('contact_') && evName !== 'contact_click') {
        const ch = evName.replace('contact_', '');
        contactChannels[ch] = events[evName];
      }
    });
    try {
      const chRows = runGaReport(['customEvent:contact_channel'], ['eventCount'], '30daysAgo', 'today', 30);
      chRows.forEach(r => {
        if (r.dims[0] && r.dims[0] !== '(not set)') {
          contactChannels[r.dims[0]] = Math.max(contactChannels[r.dims[0]] || 0, r.mets[0]);
        }
      });
    } catch (err) {}
    const totalContactClicks = Object.values(contactChannels).reduce((sum, v) => sum + v, 0) || (events['contact_click'] || 0);

    const locRows = runGaReport(['city', 'country'], ['activeUsers', 'screenPageViews'], '30daysAgo', 'today', 25);
    const locations = {};
    const allCityPoints = [];
    locRows.forEach((r, idx) => {
      const city = r.dims[0] === '(not set)' ? 'Unknown' : r.dims[0];
      const country = r.dims[1] === '(not set)' ? 'Unknown' : r.dims[1];
      const label = city !== 'Unknown' ? `${city}, ${country}` : country;
      locations[label] = (locations[label] || 0) + r.mets[0];
      if (idx < 15 && country !== 'Unknown') {
        const coords = geocodeCity(city, country);
        if (coords) {
          allCityPoints.push({ city, country, count: r.mets[0], lat: coords.lat, lng: coords.lng });
        }
      }
    });

    const countryRows = runGaReport(['country'], ['activeUsers'], '30daysAgo', 'today', 50);
    const countriesCount = countryRows.filter(r => r.dims[0] && r.dims[0] !== '(not set)').length;

    const refRows = runGaReport(['sessionSourceMedium'], ['sessions'], '30daysAgo', 'today', 20);
    const referrers = {};
    refRows.forEach(r => { referrers[r.dims[0]] = r.mets[0]; });

    const devRows = runGaReport(['deviceCategory'], ['activeUsers'], '30daysAgo', 'today', 10);
    const devices = {};
    devRows.forEach(r => { devices[r.dims[0]] = r.mets[0]; });
    rtDeviceRows.forEach(r => {
      devices[r.dims[0]] = Math.max(devices[r.dims[0]] || 0, r.mets[0] || 0);
    });

    const brRows = runGaReport(['browser'], ['activeUsers'], '30daysAgo', 'today', 10);
    const browsers = {};
    brRows.forEach(r => { browsers[r.dims[0]] = r.mets[0]; });

    const osRows = runGaReport(['operatingSystem'], ['activeUsers'], '30daysAgo', 'today', 10);
    const os = {};
    osRows.forEach(r => { os[r.dims[0]] = r.mets[0]; });

    const pageRows = runGaReport(['pagePath'], ['screenPageViews'], '30daysAgo', 'today', 15);
    const pages = {};
    pageRows.forEach(r => { pages[r.dims[0]] = r.mets[0]; });

    const payload = {
      source: 'ga4',
      propertyId: GA4_PROPERTY_ID,
      generatedAt: Date.now(),
      realtime: {
        active30,
        active5,
        minuteBuckets,
        points: realtimePoints,
        devices: rtDeviceRows.map(r => ({ device: r.dims[0], count: r.mets[0] }))
      },
      kpis: {
        pageViews: totalPageViews,
        activeUsers: totalUsers,
        sessions: totalSessions,
        cvDownloads: events['cv_download'] || 0,
        contactClicks: totalContactClicks,
        snapsViews: pages['/snaps/'] || pages['/snaps/index.html'] || 0,
        linkedinPostClicks: events['linkedin_post_click'] || 0,
        countriesCount: Math.max(countriesCount, realtimePoints.filter(p => p.country !== 'Unknown').length)
      },
      events,
      contactChannels,
      daily,
      locations,
      allCityPoints,
      referrers,
      devices,
      browsers,
      os,
      pages
    };

    return ContentService
      .createTextOutput(JSON.stringify(payload))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ error: err.message || String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
