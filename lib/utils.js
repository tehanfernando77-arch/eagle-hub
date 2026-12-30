// Cinesubz Style: First-Click Ad, Second-Click Content
export function triggerAdsterra(itemId, settings) {
  if (!settings?.ads_enabled || !settings?.adsterra_link) return false;

  const maxAds = settings.ads_per_video || 1;
  const key = `eagle_ad_${itemId}`;
  const shownCount = parseInt(sessionStorage.getItem(key) || "0", 10);

  if (shownCount < maxAds) {
    sessionStorage.setItem(key, String(shownCount + 1));
    window.open(settings.adsterra_link, "_blank", "noopener,noreferrer");
    return true; // Ad එක Open වුණා, Content එක තාම Open කරන්න එපා
  }
  return false; // දැනටමත් Ad පෙන්නුවා, කෙලින්ම Content එකට යන්න
}

// Views ගාන ලස්සනට පෙන්නන්න (උදා: 1200 -> 1.2K)
export function formatViews(num) {
  if (!num) return "0";
  if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
  if (num >= 1000) return (num / 1000).toFixed(1).replace(/\.0$/, "") + "K";
  return String(num);
}

// Upload කරපු වෙලාව (උදා: 2 hours ago)
export function timeAgo(dateString) {
  if (!dateString) return "";
  const seconds = Math.floor((new Date() - new Date(dateString)) / 1000);
  if (seconds < 60) return "Just now";
  const intervals = [
    { label: "year", secs: 31536000 },
    { label: "month", secs: 2592000 },
    { label: "day", secs: 86400 },
    { label: "hour", secs: 3600 },
    { label: "min", secs: 60 },
  ];
  for (const i of intervals) {
    const count = Math.floor(seconds / i.secs);
    if (count >= 1) return `${count} ${i.label}${count > 1 ? "s" : ""} ago`;
  }
  return "Just now";
}

// Saved / Watch Later Helpers
export function getSavedIds() {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem("eagle_saved") || "[]");
  } catch {
    return [];
  }
}

export function toggleSavedId(id) {
  const saved = getSavedIds();
  const exists = saved.includes(id);
  const updated = exists ? saved.filter((x) => x !== id) : [id, ...saved];
  localStorage.setItem("eagle_saved", JSON.stringify(updated));
  return !exists;
}

// Continue Watching Helpers
export function getContinueWatching() {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem("eagle_progress") || "{}");
  } catch {
    return {};
  }
}

export function saveWatchProgress(id, currentTime, duration) {
  if (!id || !duration || currentTime < 5) return;
  const progress = getContinueWatching();
  if (currentTime / duration > 0.95) {
    delete progress[id];
  } else {
    progress[id] = { currentTime, duration, updatedAt: Date.now() };
  }
  localStorage.setItem("eagle_progress", JSON.stringify(progress));
}
