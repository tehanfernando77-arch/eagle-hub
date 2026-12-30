"use client";
import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import {
  Menu, X, BarChart3, Upload, Film, DollarSign, Megaphone,
  MessageSquare, LogOut, Trash2, Edit3, Pin, EyeOff, Eye,
  Check, HardDrive, Wrench
} from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip
} from "recharts";

const TEN_GB = 10 * 1024 * 1024 * 1024;

// Video එකෙන් ඉබේම Thumbnail එකයි Duration එකයි ගන්න Function එක
function extractVideoMeta(file) {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    const url = URL.createObjectURL(file);
    video.src = url;

    video.onloadedmetadata = () => {
      const dur = video.duration || 0;
      const m = Math.floor(dur / 60);
      const s = Math.floor(dur % 60);
      const durationStr = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
      video.currentTime = Math.min(2, dur / 2 || 0.5);

      video.onseeked = () => {
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 360;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            resolve({ durationStr, thumbBlob: blob });
          },
          "image/jpeg",
          0.8
        );
      };
    };

    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ durationStr: "00:00", thumbBlob: null });
    };
  });
}

// Progress Bar එකත් එක්ක R2 එකට Direct Upload කරන Function එක
async function uploadToR2(file, folder, token, onProgress) {
  const res = await fetch("/api/r2", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      fileName: file.name || `file-${Date.now()}.jpg`,
      fileType: file.type || "application/octet-stream",
      folder,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "R2 URL Error");

  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", data.uploadUrl);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("Upload failed")));
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(file);
  });

  return { key: data.key, publicUrl: data.publicUrl };
}

export default function AdminPanel() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");

  const [menuOpen, setMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("dashboard");

  // Data States
  const [items, setItems] = useState([]);
  const [analytics, setAnalytics] = useState([]);
  const [requests, setRequests] = useState([]);
  const [settings, setSettings] = useState({
    adsterra_link: "",
    ads_enabled: true,
    ads_per_video: 1,
    notice_text: "",
    notice_enabled: false,
    maintenance_mode: false,
  });

  // Upload Form States
  const [mediaType, setMediaType] = useState("video");
  const [files, setFiles] = useState([]);
  const [customThumb, setCustomThumb] = useState(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [quality, setQuality] = useState("1080P");
  const [duration, setDuration] = useState("");
  const [initialViews, setInitialViews] = useState(0);
  const [isTrending, setIsTrending] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [status, setStatus] = useState("published");
  const [scheduledAt, setScheduledAt] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadMsg, setUploadMsg] = useState("");

  // Manage States
  const [searchManage, setSearchManage] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [editingItem, setEditingItem] = useState(null);
  const [saveMsg, setSaveMsg] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, sess) => {
      setSession(sess);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session) loadAllData();
  }, [session]);

  async function loadAllData() {
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const [mRes, aRes, rRes, sRes] = await Promise.all([
      supabase.from("media_items").select("*").order("created_at", { ascending: false }),
      supabase.from("analytics_events").select("*").gte("created_at", weekAgo),
      supabase.from("video_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("site_settings").select("*").eq("id", 1).single(),
    ]);
    setItems(mRes.data || []);
    setAnalytics(aRes.data || []);
    setRequests(rRes.data || []);
    if (sRes.data) setSettings(sRes.data);
  }

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setLoginError(error.message);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setMenuOpen(false);
  };

  // Single & Bulk Upload Handler
  const handleUpload = async (e) => {
    e.preventDefault();
    if (!files.length) return alert("Select at least one file!");
    setUploading(true);
    setUploadProgress(0);

    try {
      const token = session.access_token;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const isBulk = files.length > 1;
        setUploadMsg(`Uploading ${i + 1} of ${files.length}: ${file.name}`);

        let itemDuration = duration;
        let thumbUrl = "";
        let thumbKey = "";
        let totalSize = file.size;

        // Upload main media
        const mediaUploaded = await uploadToR2(
          file,
          mediaType === "video" ? "videos" : "photos",
          token,
          (p) => setUploadProgress(p)
        );

        // Thumbnail logic
        if (mediaType === "video") {
          if (customThumb && !isBulk) {
            const tUp = await uploadToR2(customThumb, "thumbnails", token);
            thumbUrl = tUp.publicUrl;
            thumbKey = tUp.key;
            totalSize += customThumb.size;
          } else {
            const meta = await extractVideoMeta(file);
            if (!itemDuration) itemDuration = meta.durationStr;
            if (meta.thumbBlob) {
              const tFile = new File([meta.thumbBlob], `thumb-${Date.now()}.jpg`, { type: "image/jpeg" });
              const tUp = await uploadToR2(tFile, "thumbnails", token);
              thumbUrl = tUp.publicUrl;
              thumbKey = tUp.key;
              totalSize += tFile.size;
            }
          }
        } else {
          thumbUrl = mediaUploaded.publicUrl;
        }

        const finalTitle = isBulk
          ? file.name.replace(/\.[^/.]+$/, "")
          : title || file.name.replace(/\.[^/.]+$/, "");

        await supabase.from("media_items").insert([
          {
            title: finalTitle,
            description,
            media_type: mediaType,
            quality,
            duration: mediaType === "video" ? itemDuration || "00:00" : "",
            views: Number(initialViews) || 0,
            is_trending: isTrending,
            is_pinned: isPinned,
            status,
            scheduled_at: status === "scheduled" && scheduledAt ? new Date(scheduledAt).toISOString() : null,
            file_size: totalSize,
            media_url: mediaUploaded.publicUrl,
            thumbnail_url: thumbUrl,
            media_key: mediaUploaded.key,
            thumbnail_key: thumbKey || null,
          },
        ]);
      }

      setUploadMsg("Upload Complete! ✓");
      setFiles([]);
      setCustomThumb(null);
      setTitle("");
      setDescription("");
      setDuration("");
      setInitialViews(0);
      loadAllData();
      setTimeout(() => setUploadMsg(""), 2500);
    } catch (err) {
      alert("Upload Error: " + err.message);
    } finally {
      setUploading(false);
    }
  };

  // Single / Bulk Delete
  const deleteItems = async (idsToDelete) => {
    if (!idsToDelete.length) return;
    if (!confirm(`Delete ${idsToDelete.length} item(s) permanently?`)) return;

    const targetItems = items.filter((i) => idsToDelete.includes(i.id));
    const keys = targetItems.flatMap((i) => [i.media_key, i.thumbnail_key]).filter(Boolean);

    if (keys.length) {
      await fetch("/api/r2", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ keys }),
      });
    }

    await supabase.from("media_items").delete().in("id", idsToDelete);
    setSelectedIds([]);
    loadAllData();
  };

  // Save Edited Item
  const saveEdit = async (e) => {
    e.preventDefault();
    const { id, title, description, views, likes, quality, duration, is_trending, is_pinned, status, scheduled_at } = editingItem;
    await supabase
      .from("media_items")
      .update({
        title,
        description,
        views: Number(views) || 0,
        likes: Number(likes) || 0,
        quality,
        duration,
        is_trending,
        is_pinned,
        status,
        scheduled_at: status === "scheduled" && scheduled_at ? new Date(scheduled_at).toISOString() : null,
      })
      .eq("id", id);
    setEditingItem(null);
    loadAllData();
  };

  // Save Site Settings
  const saveSettings = async () => {
    await supabase.from("site_settings").upsert({ id: 1, ...settings });
    setSaveMsg("Settings Saved! ✓");
    setTimeout(() => setSaveMsg(""), 2000);
  };

  // Analytics Calculations
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayViews = analytics.filter((a) => a.event_type === "view" && a.created_at.startsWith(todayStr)).length;
  const todayDownloads = analytics.filter((a) => a.event_type === "download" && a.created_at.startsWith(todayStr)).length;
  const weekViews = analytics.filter((a) => a.event_type === "view").length;
  const weekDownloads = analytics.filter((a) => a.event_type === "download").length;

  const chartData = Array.from({ length: 7 }).map((_, idx) => {
    const d = new Date(Date.now() - (6 - idx) * 86400000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", { weekday: "short" });
    return {
      day: label,
      views: analytics.filter((a) => a.event_type === "view" && a.created_at.startsWith(key)).length,
      downloads: analytics.filter((a) => a.event_type === "download" && a.created_at.startsWith(key)).length,
    };
  });

  const totalBytes = items.reduce((acc, i) => acc + (i.file_size || 0), 0);
  const usedGB = (totalBytes / (1024 * 1024 * 1024)).toFixed(2);
  const usedPercent = Math.min(100, (totalBytes / TEN_GB) * 100).toFixed(1);
  const topVideos = [...items].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 5);

  if (authLoading) return <div className="min-h-screen flex items-center justify-center">Loading...</div>;

  // Login Screen
  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#0a0a0a] text-white">
        <form onSubmit={handleLogin} className="w-full max-w-sm bg-[#161616] p-6 rounded-2xl border border-zinc-800 space-y-4">
          <h1 className="text-xl font-extrabold text-center">
            EAGLE <span className="bg-red-600 px-1.5 py-0.5 rounded text-sm">ADMIN</span>
          </h1>
          {loginError && <p className="text-xs text-red-400 text-center">{loginError}</p>}
          <input
            type="email"
            placeholder="Admin Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm"
          />
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm"
          />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 font-semibold text-sm">
            Login
          </button>
        </form>
      </div>
    );
  }

  const navItems = [
    { id: "dashboard", label: "Dashboard & Analytics", icon: BarChart3 },
    { id: "upload", label: "Upload Media", icon: Upload },
    { id: "manage", label: "Manage Content", icon: Film },
    { id: "ads", label: "Ads Control", icon: DollarSign },
    { id: "notice", label: "Notice & Maintenance", icon: Megaphone },
    { id: "requests", label: `Requests (${requests.filter((r) => r.status === "pending").length})`, icon: MessageSquare },
  ];

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white pb-12">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-[#111]/95 backdrop-blur border-b border-zinc-800 px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => setMenuOpen(true)} className="p-2 -ml-1 rounded-lg hover:bg-zinc-800">
            <Menu className="w-6 h-6" />
          </button>
          <span className="font-extrabold text-base">
            EAGLE <span className="bg-red-600 px-1.5 py-0.5 rounded text-xs">ADMIN</span>
          </span>
        </div>
        <a href="/" target="_blank" className="text-xs bg-zinc-800 px-3 py-1.5 rounded-lg hover:bg-zinc-700">
          View Site ↗
        </a>
      </header>

      {/* Slide-out Admin Menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMenuOpen(false)} />
          <div className="relative w-72 max-w-[80vw] bg-[#141414] h-full p-5 flex flex-col justify-between z-10">
            <div>
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-zinc-800">
                <span className="font-bold">Admin Menu</span>
                <button onClick={() => setMenuOpen(false)}><X className="w-5 h-5" /></button>
              </div>
              <nav className="space-y-1.5">
                {navItems.map((n) => {
                  const Icon = n.icon;
                  return (
                    <button
                      key={n.id}
                      onClick={() => { setActiveTab(n.id); setMenuOpen(false); }}
                      className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium ${
                        activeTab === n.id ? "bg-red-600 text-white" : "hover:bg-zinc-800"
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      {n.label}
                    </button>
                  );
                })}
              </nav>
            </div>
            <button onClick={handleLogout} className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium text-red-400 hover:bg-zinc-800">
              <LogOut className="w-5 h-5" /> Logout
            </button>
          </div>
        </div>
      )}

      <main className="max-w-4xl mx-auto p-4 space-y-6">
        {/* 1. DASHBOARD & ANALYTICS */}
        {activeTab === "dashboard" && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: "Today Views", val: todayViews },
                { label: "Today Downloads", val: todayDownloads },
                { label: "Week Views", val: weekViews },
                { label: "Week Downloads", val: weekDownloads },
              ].map((s, i) => (
                <div key={i} className="bg-[#161616] p-4 rounded-xl border border-zinc-800">
                  <p className="text-xs text-zinc-400">{s.label}</p>
                  <p className="text-2xl font-bold mt-1">{s.val}</p>
                </div>
              ))}
            </div>

            {/* Storage Meter */}
            <div className="bg-[#161616] p-4 rounded-xl border border-zinc-800">
              <div className="flex items-center justify-between text-sm mb-2">
                <span className="flex items-center gap-2 font-semibold"><HardDrive className="w-4 h-4 text-red-500" /> R2 Storage (10GB Free)</span>
                <span className="text-xs text-zinc-400">{usedGB} GB / 10 GB ({usedPercent}%)</span>
              </div>
              <div className="w-full h-2.5 bg-zinc-800 rounded-full overflow-hidden">
                <div className="h-full bg-red-600 rounded-full" style={{ width: `${usedPercent}%` }} />
              </div>
            </div>

            {/* 7-Day Chart */}
            <div className="bg-[#161616] p-4 rounded-xl border border-zinc-800">
              <h3 className="text-sm font-bold mb-4">Last 7 Days Activity</h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <XAxis dataKey="day" stroke="#71717a" fontSize={12} />
                    <YAxis stroke="#71717a" fontSize={12} />
                    <Tooltip contentStyle={{ backgroundColor: "#18181b", border: "1px solid #27272a", borderRadius: "8px" }} />
                    <Bar dataKey="views" fill="#ef4444" radius={[4, 4, 0, 0]} name="Views" />
                    <Bar dataKey="downloads" fill="#3b82f6" radius={[4, 4, 0, 0]} name="Downloads" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Top Videos */}
            <div className="bg-[#161616] p-4 rounded-xl border border-zinc-800">
              <h3 className="text-sm font-bold mb-3">Top Viewed Content</h3>
              <div className="space-y-2.5">
                {topVideos.map((v) => (
                  <div key={v.id} className="flex items-center justify-between text-xs bg-zinc-900/70 p-2.5 rounded-lg">
                    <span className="truncate pr-3 font-medium">{v.title}</span>
                    <span className="shrink-0 text-zinc-400">{v.views} views • {v.downloads || 0} DL</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 2. UPLOAD MEDIA (SINGLE & BULK) */}
        {activeTab === "upload" && (
          <form onSubmit={handleUpload} className="bg-[#161616] p-5 rounded-2xl border border-zinc-800 space-y-4">
            <h2 className="text-lg font-bold">Upload Media (Single or Bulk)</h2>

            <div className="flex gap-2">
              {["video", "photo"].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setMediaType(t)}
                  className={`flex-1 py-2 rounded-xl text-sm font-semibold capitalize ${
                    mediaType === t ? "bg-red-600" : "bg-zinc-900 text-zinc-400"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Select File(s) — Multiple allowed for Bulk Upload</label>
              <input
                type="file"
                multiple
                accept={mediaType === "video" ? "video/*" : "image/*"}
                onChange={(e) => setFiles(Array.from(e.target.files || []))}
                className="w-full text-xs bg-zinc-900 p-3 rounded-xl border border-zinc-700"
                required
              />
            </div>

            {mediaType === "video" && files.length <= 1 && (
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Custom Thumbnail (Optional — Auto-generated if empty)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setCustomThumb(e.target.files?.[0] || null)}
                  className="w-full text-xs bg-zinc-900 p-2.5 rounded-xl border border-zinc-700"
                />
              </div>
            )}

            {files.length <= 1 && (
              <input
                type="text"
                placeholder="Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm"
              />
            )}

            <textarea
              rows={3}
              placeholder="Description..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm"
            />

            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="Quality (1080P)"
                value={quality}
                onChange={(e) => setQuality(e.target.value)}
                className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs"
              />
              <input
                type="text"
                placeholder="Duration (Auto)"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs"
              />
              <input
                type="number"
                placeholder="Start Views"
                value={initialViews}
                onChange={(e) => setInitialViews(e.target.value)}
                className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-4 text-xs">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={isTrending} onChange={(e) => setIsTrending(e.target.checked)} /> Trending Now
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={isPinned} onChange={(e) => setIsPinned(e.target.checked)} /> Pin to Top
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="px-3 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs"
              >
                <option value="published">Publish Now</option>
                <option value="draft">Save as Draft (Hidden)</option>
                <option value="scheduled">Schedule Publish</option>
              </select>
              {status === "scheduled" && (
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  required
                  className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs"
                />
              )}
            </div>

            {uploading && (
              <div className="space-y-1">
                <p className="text-xs text-zinc-400">{uploadMsg} ({uploadProgress}%)</p>
                <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div className="h-full bg-red-600 transition-all" style={{ width: `${uploadProgress}%` }} />
                </div>
              </div>
            )}
            {!uploading && uploadMsg && <p className="text-xs text-green-400 font-semibold">{uploadMsg}</p>}

            <button
              type="submit"
              disabled={uploading}
              className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-700 font-bold text-sm disabled:opacity-50"
            >
              {uploading ? "Uploading..." : "Publish Media"}
            </button>
          </form>
        )}

        {/* 3. MANAGE CONTENT */}
        {activeTab === "manage" && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Search content..."
                value={searchManage}
                onChange={(e) => setSearchManage(e.target.value)}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#161616] border border-zinc-800 text-sm"
              />
              {selectedIds.length > 0 && (
                <button
                  onClick={() => deleteItems(selectedIds)}
                  className="px-3.5 py-2.5 rounded-xl bg-red-600 text-xs font-bold flex items-center gap-1"
                >
                  <Trash2 className="w-4 h-4" /> Delete ({selectedIds.length})
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {items
                .filter((i) => i.title?.toLowerCase().includes(searchManage.toLowerCase()))
                .map((item) => (
                  <div key={item.id} className="bg-[#161616] p-3 rounded-xl border border-zinc-800 flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(item.id)}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked ? [...prev, item.id] : prev.filter((x) => x !== item.id)
                        )
                      }
                    />
                    <img src={item.thumbnail_url || item.media_url} alt="" className="w-16 h-10 object-cover rounded-lg bg-zinc-900 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold truncate">{item.title}</p>
                      <p className="text-[11px] text-zinc-400">
                        {item.views} views • {item.status} {item.is_pinned ? "• 📌 Pinned" : ""}
                      </p>
                    </div>
                    <button onClick={() => setEditingItem(item)} className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700">
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button onClick={() => deleteItems([item.id])} className="p-2 rounded-lg bg-red-600/20 text-red-500 hover:bg-red-600/30">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* 4. ADS CONTROL */}
        {activeTab === "ads" && (
          <div className="bg-[#161616] p-5 rounded-2xl border border-zinc-800 space-y-4">
            <h2 className="text-lg font-bold">Adsterra Control</h2>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Adsterra Direct Link URL</label>
              <input
                type="url"
                placeholder="https://..."
                value={settings.adsterra_link || ""}
                onChange={(e) => setSettings({ ...settings, adsterra_link: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Ads per Video (Click Count)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={settings.ads_per_video || 1}
                onChange={(e) => setSettings({ ...settings, ads_per_video: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm"
              />
            </div>
            <label className="flex items-center justify-between p-3 rounded-xl bg-zinc-900">
              <span className="text-sm font-medium">Enable Ads on Site</span>
              <input
                type="checkbox"
                checked={!!settings.ads_enabled}
                onChange={(e) => setSettings({ ...settings, ads_enabled: e.target.checked })}
                className="w-5 h-5 accent-red-600"
              />
            </label>
            <button onClick={saveSettings} className="w-full py-2.5 rounded-xl bg-red-600 font-bold text-sm">
              Save Ad Settings
            </button>
            {saveMsg && <p className="text-xs text-green-400 text-center">{saveMsg}</p>}
          </div>
        )}

        {/* 5. NOTICE BANNER & MAINTENANCE */}
        {activeTab === "notice" && (
          <div className="bg-[#161616] p-5 rounded-2xl border border-zinc-800 space-y-4">
            <h2 className="text-lg font-bold">Notice Banner & Maintenance</h2>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Notice Message</label>
              <input
                type="text"
                placeholder="අලුත් video එකක් ආවා!"
                value={settings.notice_text || ""}
                onChange={(e) => setSettings({ ...settings, notice_text: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm"
              />
            </div>
            <label className="flex items-center justify-between p-3 rounded-xl bg-zinc-900">
              <span className="text-sm font-medium">Show Notice Banner</span>
              <input
                type="checkbox"
                checked={!!settings.notice_enabled}
                onChange={(e) => setSettings({ ...settings, notice_enabled: e.target.checked })}
                className="w-5 h-5 accent-red-600"
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-xl bg-zinc-900 border border-red-900/40">
              <span className="text-sm font-medium flex items-center gap-2 text-red-400">
                <Wrench className="w-4 h-4" /> Maintenance Mode
              </span>
              <input
                type="checkbox"
                checked={!!settings.maintenance_mode}
                onChange={(e) => setSettings({ ...settings, maintenance_mode: e.target.checked })}
                className="w-5 h-5 accent-red-600"
              />
            </label>
            <button onClick={saveSettings} className="w-full py-2.5 rounded-xl bg-red-600 font-bold text-sm">
              Save Changes
            </button>
            {saveMsg && <p className="text-xs text-green-400 text-center">{saveMsg}</p>}
          </div>
        )}

        {/* 6. USER REQUESTS */}
        {activeTab === "requests" && (
          <div className="space-y-3">
            <h2 className="text-lg font-bold">Video Requests</h2>
            {requests.length === 0 ? (
              <p className="text-sm text-zinc-500">No requests yet.</p>
            ) : (
              requests.map((r) => (
                <div key={r.id} className="bg-[#161616] p-4 rounded-xl border border-zinc-800 flex items-center justify-between gap-3">
                  <div>
                    <p className={`text-sm ${r.status === "completed" ? "line-through text-zinc-500" : ""}`}>{r.request_text}</p>
                    <p className="text-[11px] text-zinc-500 mt-1">{new Date(r.created_at).toLocaleString()}</p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {r.status !== "completed" && (
                      <button
                        onClick={async () => {
                          await supabase.from("video_requests").update({ status: "completed" }).eq("id", r.id);
                          loadAllData();
                        }}
                        className="p-2 rounded-lg bg-green-600/20 text-green-400"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={async () => {
                        await supabase.from("video_requests").delete().eq("id", r.id);
                        loadAllData();
                      }}
                      className="p-2 rounded-lg bg-red-600/20 text-red-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {/* Edit Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="w-full max-w-md bg-[#161616] p-5 rounded-2xl border border-zinc-800 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold">Edit Media</h3>
              <button type="button" onClick={() => setEditingItem(null)}><X className="w-5 h-5" /></button>
            </div>
            <input
              type="text"
              value={editingItem.title || ""}
              onChange={(e) => setEditingItem({ ...editingItem, title: e.target.value })}
              placeholder="Title"
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm"
            />
            <textarea
              rows={3}
              value={editingItem.description || ""}
              onChange={(e) => setEditingItem({ ...editingItem, description: e.target.value })}
              placeholder="Description"
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-zinc-400">Views</label>
                <input
                  type="number"
                  value={editingItem.views || 0}
                  onChange={(e) => setEditingItem({ ...editingItem, views: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400">Likes</label>
                <input
                  type="number"
                  value={editingItem.likes || 0}
                  onChange={(e) => setEditingItem({ ...editingItem, likes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-sm"
                />
              </div>
            </div>
            <div className="flex gap-4 text-xs pt-1">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={!!editingItem.is_trending} onChange={(e) => setEditingItem({ ...editingItem, is_trending: e.target.checked })} /> Trending
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={!!editingItem.is_pinned} onChange={(e) => setEditingItem({ ...editingItem, is_pinned: e.target.checked })} /> Pin to Top
              </label>
            </div>
            <select
              value={editingItem.status || "published"}
              onChange={(e) => setEditingItem({ ...editingItem, status: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs"
            >
              <option value="published">Published</option>
              <option value="draft">Draft (Hidden)</option>
              <option value="scheduled">Scheduled</option>
            </select>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-red-600 font-bold text-sm">
              Save Changes
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
