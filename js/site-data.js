import { db } from './firebase-config.js';
import { collection, doc, getDoc, getDocs, setDoc, increment } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// --- ANALYTICS TRACKING HELPER ---
async function trackEvent(eventName) {
  try {
    const statsRef = doc(db, "analytics", "stats");
    await setDoc(statsRef, { [eventName]: increment(1) }, { merge: true });
  } catch (e) {
    console.warn("Track event error:", e);
  }
}
window.trackEvent = trackEvent;

// Global Delegated Click Tracker (100% Reliable Tracking)
document.addEventListener('click', (e) => {
  const target = e.target.closest('#download-cv-btn, .c-card, .post-link');
  if (!target) return;

  if (target.id === 'download-cv-btn') {
    const href = target.getAttribute('href');
    if (href && href !== 'javascript:void(0)') {
      trackEvent('cvDownloads');
    }
  } else if (target.classList.contains('c-card')) {
    const labelEl = target.querySelector('.c-type');
    const label = labelEl ? labelEl.textContent : 'link';
    const cleanLabel = label.toLowerCase().replace(/[^a-z0-9]/g, '_');
    trackEvent('contact_' + cleanLabel);
    trackEvent('totalContactClicks');
  } else if (target.classList.contains('post-link')) {
    trackEvent('linkedinPostClicks');
  }
});

// Skeleton logic
function setSkeleton(selector) {
  const container = document.querySelector(selector);
  if (container) {
    container.innerHTML = '<div style="opacity:0.5; animation: pulse 1.5s infinite; padding: 20px;">Loading content...</div>';
  }
}

async function fetchSiteData() {
  // Track Page View
  trackEvent('pageViews');

  setSkeleton('#posts-container');
  setSkeleton('#life-container');
  setSkeleton('.contact-grid');

  // 1. HERO
  try {
    const heroDoc = await getDoc(doc(db, "site_content", "hero"));
    if (heroDoc.exists()) {
      const heroData = heroDoc.data();
      const heroText = document.querySelector('.hero-tagline');
      if (heroText && heroData.description) heroText.textContent = heroData.description;
      const heroPhoto = document.querySelector('.photo-inner img');
      if (heroPhoto && (heroData.photoUrl || heroData.photo_url)) {
        heroPhoto.src = heroData.photoUrl || heroData.photo_url;
        heroPhoto.srcset = ""; 
        const sourceNode = document.querySelector('.photo-inner source');
        if (sourceNode) sourceNode.srcset = "";
      }
    }
  } catch (e) {
    console.warn("Hero fetch error:", e);
  }

  // 2. THINKING (Posts)
  try {
    const thinkingSnap = await getDocs(collection(db, "thinking"));
    let thinkingPosts = thinkingSnap.docs.map(d => d.data());
    
    const postsContainer = document.getElementById('posts-container');
    if (postsContainer) {
      if (thinkingPosts.length === 0) {
        postsContainer.innerHTML = '';
      } else {
        thinkingPosts.sort((a, b) => (a.sortOrder ?? a.sort_order ?? 0) - (b.sortOrder ?? b.sort_order ?? 0));
        postsContainer.innerHTML = thinkingPosts.map(post => `
          <div class="post-card">
            <span class="post-date">${post.date || ''}</span>
            <p class="post-text">${post.text || post.description || ''}</p>
            <a href="${post.link || post.url || '#'}" target="_blank" rel="noopener" class="post-link">Read on LinkedIn ↗</a>
          </div>
        `).join('');
      }
    }
  } catch (e) {
    console.warn("Thinking fetch error:", e);
  }

  // 3. LIFE (Milestones)
  try {
    const lifeSnap = await getDocs(collection(db, "life"));
    let lifeSlices = lifeSnap.docs.map(d => d.data());

    const lifeContainer = document.getElementById('life-container');
    if (lifeContainer) {
      if (lifeSlices.length === 0) {
        lifeContainer.innerHTML = '';
      } else {
        lifeSlices.sort((a, b) => (a.sortOrder ?? a.sort_order ?? 0) - (b.sortOrder ?? b.sort_order ?? 0));
        lifeContainer.innerHTML = lifeSlices.map(slice => {
          const imgPath = slice.imagePath || slice.image_path || slice.photo || '';
          const isMissing = slice.imageMissing || slice.image_missing || !imgPath;
          return `
            <div class="life-card">
              <div class="life-img-wrap">
                ${isMissing ? '' : `
                  <img src="${imgPath}" loading="lazy" decoding="async" width="280" height="180" alt="${slice.title || ''}" class="life-img" onerror="this.style.display='none'">
                `}
              </div>
              <div class="life-content">
                <h3 class="life-title">${slice.title || ''}</h3>
                <p class="life-caption">${slice.caption || slice.description || ''}</p>
                <span class="life-date">${slice.date || ''}</span>
              </div>
            </div>
          `;
        }).join('');
      }
    }
  } catch (e) {
    console.warn("Life fetch error:", e);
  }

  // 4. CONTACT LINKS
  try {
    const contactSnap = await getDocs(collection(db, "contact"));
    let contactLinks = contactSnap.docs.map(d => d.data());

    const contactContainer = document.querySelector('.contact-grid');
    if (contactContainer) {
      if (contactLinks.length === 0) {
        contactContainer.innerHTML = '';
      } else {
        contactLinks.sort((a, b) => (a.sortOrder ?? a.sort_order ?? 0) - (b.sortOrder ?? b.sort_order ?? 0));
        const CONTACT_ICONS = {
          phone: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
          email: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
          linkedin: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z"/></svg>',
          instagram: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6m9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8 1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3z"/></svg>',
          tiktok: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.6 5.82s.51.5 0 0A4.278 4.278 0 0 1 15.54 3h-3.09v12.4a2.592 2.592 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48z"/></svg>',
          github: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2A10 10 0 0 0 2 12c0 4.42 2.87 8.17 6.84 9.5.5.08.66-.23.66-.5v-1.69c-2.77.6-3.36-1.34-3.36-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.87 1.52 2.34 1.07 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.92 0-1.11.38-2 1.03-2.71-.1-.25-.45-1.29.1-2.64 0 0 .84-.27 2.75 1.02.79-.22 1.65-.33 2.5-.33.85 0 1.71.11 2.5.33 1.91-1.29 2.75-1.02 2.75-1.02.55 1.35.2 2.39.1 2.64.65.71 1.03 1.6 1.03 2.71 0 3.82-2.34 4.66-4.57 4.91.36.31.69.92.69 1.85V21c0 .27.16.59.67.5C19.14 20.16 22 16.42 22 12A10 10 0 0 0 12 2z"/></svg>',
          link: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>'
        };
        const getContactIconSvg = (iconClass, label) => {
          const hint = `${iconClass || ''} ${label || ''}`.toLowerCase();
          if (hint.includes('phone')) return CONTACT_ICONS.phone;
          if (hint.includes('envelope') || hint.includes('mail')) return CONTACT_ICONS.email;
          if (hint.includes('linkedin')) return CONTACT_ICONS.linkedin;
          if (hint.includes('instagram')) return CONTACT_ICONS.instagram;
          if (hint.includes('tiktok')) return CONTACT_ICONS.tiktok;
          if (hint.includes('github')) return CONTACT_ICONS.github;
          return CONTACT_ICONS.link;
        };

        contactContainer.innerHTML = contactLinks.map(link => {
          const displayVal = getDisplayValue(link.label, link.url);
          const iconSvg = getContactIconSvg(link.icon, link.label);
          return `
            <a href="${link.url}" target="_blank" rel="noopener" class="c-card">
              <div class="c-icon-wrap">
                ${iconSvg}
              </div>
              <div class="c-text">
                <div class="c-type">${link.label}</div>
                <div class="c-value">${displayVal}</div>
              </div>
              <span class="c-arrow">↗</span>
            </a>
          `;
        }).join('');
      }
    }
  } catch (e) {
    console.warn("Contact fetch error:", e);
  }

  // 5. CV VERSION
  try {
    const cvSnap = await getDocs(collection(db, "cv_versions"));
    const cvBtn = document.getElementById('download-cv-btn');
    if (cvBtn) {
      if (!cvSnap.empty) {
        const activeCv = cvSnap.docs.map(d => d.data()).find(v => v.isActive || v.is_active);
        if (activeCv && (activeCv.storageUrl || activeCv.storage_url)) {
          cvBtn.href = activeCv.storageUrl || activeCv.storage_url;
          cvBtn.onclick = null;
        } else {
          cvBtn.href = "javascript:void(0)";
          cvBtn.onclick = (e) => {
            e.preventDefault();
            alert("No active CV version is currently published by the administrator.");
          };
        }
      }
    }
  } catch (e) {
    console.warn("CV fetch error:", e);
  }
}

document.addEventListener('DOMContentLoaded', fetchSiteData);

function getDisplayValue(label, url) {
  if (!url) return label || '';
  if (url.startsWith('tel:')) return url.replace('tel:', '');
  if (url.startsWith('mailto:')) return url.replace('mailto:', '');
  try {
    const urlObj = new URL(url);
    if (urlObj.hostname.includes('linkedin.com')) {
      const parts = urlObj.pathname.split('/').filter(Boolean);
      return parts[parts.length - 1] || url;
    }
    if (urlObj.hostname.includes('instagram.com') || urlObj.hostname.includes('tiktok.com')) {
      const parts = urlObj.pathname.split('/').filter(Boolean);
      const username = parts[parts.length - 1] || '';
      return username.startsWith('@') ? username : '@' + username;
    }
  } catch (e) {
    // Fallback
  }
  return label || url;
}
