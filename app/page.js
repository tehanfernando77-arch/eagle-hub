"use client";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import Header from "@/components/Header";
import { VideoCard, SkeletonGrid } from "@/components/VideoCard";
import { getSavedIds, getContinueWatching, triggerAdsterra } from "@/lib/utils";
import { X, Download, Wrench } from "lucide-react";

function HomeContent() {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState(searchParams.get("tab") || "home");
  const [searchQuery, setSearchQuery] = useState(searchParams.get("q") || "");
  const [quickFilter, setQuickFilter] = useState("All");

  const [items, setItems] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savedIds, setSavedIds] = useState([]);
  const [continueIds, setContinueIds] = useState([]);
  const [lightboxPhoto, setLightboxPhoto] = useState(null);

  useEffect(() => {
    setSavedIds(getSavedIds());
    setContinueIds(Object.keys(getContinueWatching()));

    async function fetchData() {
      setLoading(true);
      const [{ data: mediaData }, { data: settingsData }] = await Promise.all([
        supabase
          .from("media_items")
          .select("*")
          .order("is_pinned", { ascending: false })
          .order("created_at", { ascending: false }),
        supabase.from("site_settings").select("*").eq("id", 1).single(),
      ]);
      setItems(mediaData || []);
      setSettings(settingsData || null);
      setLoading(false);
    }
    fetchData();
  }, []);

  if (settings?.maintenance_mode) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-[#0a0a0a] text-white">
        <Wrench className="w-14 h-14 text-red-500 mb-4" />
        <h1 className="text-2xl font-bold mb-2">Eagle Hub is Updating</h1>
        <p className="text-zinc-400 text-sm max-w-sm">
          අපි පොඩි Update එකක් කරන ගමන් ඉන්නේ. ටික වෙලාවකින් ආයෙත් එන්න!
        </p>
      </div>
    );
  }

  // Filter Logic
  const filteredItems = items.filter((item) => {
    if (activeTab === "videos" && item.media_type !== "video") return false;
    if (activeTab === "photos" && item.media_type !== "photo") return false;
    if (activeTab === "saved" && !savedIds.includes(item.id)) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        item.title?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q);
      if (!match) return false;
    }

    if (activeTab === "home") {
      if (quickFilter === "Trending" && !item.is_trending) return false;
      if (quickFilter === "1080P" && item.quality !== "1080P") return false;
    }
    return true;
  });

  const trendingItems = items.filter((i) => i.is_trending && i.media_type === "video");
  const continueItems = items.filter((i) => continueIds.includes(i.id));

  const handlePhotoDownload = (photo) => {
    if (triggerAdsterra(`dl_${photo.id}`, settings)) return;
    const a = document.createElement("a");
    a.href = photo.media_url;
    a.download = `${photo.title || "photo"}.jpg`;
    a.target = "_blank";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="min-h-screen pb-12">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        settings={settings}
      />

      <main className="max-w-5xl mx-auto px-3 pt-4 space-y-6">
        {/* Quick Filter Tags (Home only) */}
        {activeTab === "home" && !searchQuery && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {["All", "Trending", "1080P", "New"].map((tag) => (
              <button
                key={tag}
                onClick={() => setQuickFilter(tag)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold shrink-0 transition ${
                  quickFilter === tag
                    ? "bg-red-600 text-white"
                    : "bg-gray-200 dark:bg-zinc-900 text-gray-700 dark:text-zinc-300"
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}

        {/* Continue Watching */}
        {activeTab === "home" && !searchQuery && quickFilter === "All" && continueItems.length > 0 && (
          <section>
            <div className="flex items-center gap-2 mb-3">
              <span className="w-1 h-5 bg-red-600 rounded-full" />
              <h2 className="text-base sm:text-lg font-bold">Continue Watching</h2>
            </div>
            <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
              {continueItems.map((item) => (
                <VideoCard key={item.id} item={item} settings={settings} isHorizontal />
              ))}
            </div>
          </section>
        )}

        {/* Trending Now (Horizontal Swipe) */}
        {activeTab === "home" && !searchQuery && quickFilter === "All" && trendingItems.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="w-1 h-5 bg-red-600 rounded-full" />
                <h2 className="text-base sm:text-lg font-bold">Trending Now</h2>
              </div>
              <button
                onClick={() => setQuickFilter("Trending")}
                className="text-xs text-gray-500 dark:text-zinc-400 hover:text-red-500"
              >
                View All ›
              </button>
            </div>
            <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
              {trendingItems.map((item) => (
                <VideoCard key={item.id} item={item} settings={settings} isHorizontal />
              ))}
            </div>
          </section>
        )}

        {/* Main 2-Column Grid */}
        <section>
          <div className="flex items-center gap-2 mb-3">
            <span className="w-1 h-5 bg-red-600 rounded-full" />
            <h2 className="text-base sm:text-lg font-bold capitalize">
              {searchQuery
                ? `Search: "${searchQuery}"`
                : activeTab === "home"
                ? quickFilter === "All"
                  ? "Recently Added"
                  : quickFilter
                : activeTab}
            </h2>
          </div>

          {loading ? (
            <SkeletonGrid count={6} />
          ) : filteredItems.length === 0 ? (
            <p className="text-center text-sm text-gray-500 dark:text-zinc-400 py-12">
              No items found.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {filteredItems.map((item) => (
                <VideoCard
                  key={item.id}
                  item={item}
                  settings={settings}
                  onPhotoClick={(photo) => setLightboxPhoto(photo)}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Photo Full-Screen Lightbox */}
      {lightboxPhoto && (
        <div className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center p-4">
          <button
            onClick={() => setLightboxPhoto(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-zinc-800 text-white"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={lightboxPhoto.media_url}
            alt={lightboxPhoto.title}
            className="max-h-[75vh] max-w-full rounded-xl object-contain"
          />
          <div className="mt-4 text-center max-w-md">
            <h3 className="text-white font-bold text-sm">{lightboxPhoto.title}</h3>
            {lightboxPhoto.description && (
              <p className="text-zinc-400 text-xs mt-1">{lightboxPhoto.description}</p>
            )}
            <button
              onClick={() => handlePhotoDownload(lightboxPhoto)}
              className="mt-4 inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white px-6 py-2.5 rounded-xl text-sm font-semibold"
            >
              <Download className="w-4 h-4" /> Download Photo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="p-4"><SkeletonGrid count={6} /></div>}>
      <HomeContent />
    </Suspense>
  );
}
