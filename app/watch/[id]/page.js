"use client";
import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import Header from "@/components/Header";
import VideoPlayer from "@/components/VideoPlayer";
import { VideoCard } from "@/components/VideoCard";
import { formatViews, timeAgo, getSavedIds, toggleSavedId } from "@/lib/utils";
import { ThumbsUp, Heart, Share2, Check } from "lucide-react";

export default function WatchPage() {
  const { id } = useParams();
  const [item, setItem] = useState(null);
  const [similar, setSimilar] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);

  const [liked, setLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(0);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!id) return;
    setSaved(getSavedIds().includes(id));
    setLiked(localStorage.getItem(`eagle_like_${id}`) === "1");

    async function load() {
      setLoading(true);
      const [{ data: media }, { data: more }, { data: setts }] = await Promise.all([
        supabase.from("media_items").select("*").eq("id", id).single(),
        supabase
          .from("media_items")
          .select("*")
          .eq("media_type", "video")
          .neq("id", id)
          .order("created_at", { ascending: false })
          .limit(8),
        supabase.from("site_settings").select("*").eq("id", 1).single(),
      ]);

      if (media) {
        setItem(media);
        setLikesCount(media.likes || 0);
        // Track View
        supabase.from("analytics_events").insert([{ media_id: media.id, event_type: "view" }]).then();
        supabase
          .from("media_items")
          .update({ views: (media.views || 0) + 1 })
          .eq("id", media.id)
          .then();
      }
      setSimilar(more || []);
      setSettings(setts || null);
      setLoading(false);
    }
    load();
  }, [id]);

  const handleLike = async () => {
    if (!item || liked) return;
    const newCount = likesCount + 1;
    setLiked(true);
    setLikesCount(newCount);
    localStorage.setItem(`eagle_like_${item.id}`, "1");
    await supabase.from("media_items").update({ likes: newCount }).eq("id", item.id);
  };

  const handleSave = () => {
    if (!item) return;
    setSaved(toggleSavedId(item.id));
  };

  const shareUrl = typeof window !== "undefined" ? window.location.href : "";
  const shareText = item?.title || "Watch on Eagle Hub";

  const copyLink = () => {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="min-h-screen pb-12">
      <Header settings={settings} />

      <main className="max-w-3xl mx-auto px-3 pt-4">
        {loading ? (
          <div className="animate-pulse space-y-4">
            <div className="h-6 bg-gray-300 dark:bg-zinc-800 rounded w-3/4" />
            <div className="aspect-video bg-gray-300 dark:bg-zinc-800 rounded-xl" />
            <div className="h-20 bg-gray-200 dark:bg-zinc-900 rounded-xl" />
          </div>
        ) : !item ? (
          <p className="text-center py-16 text-gray-500">Video not found.</p>
        ) : (
          <div className="space-y-4">
            {/* Title */}
            <h1 className="text-base sm:text-xl font-bold leading-snug">{item.title}</h1>

            {/* Custom Video Player */}
            <VideoPlayer item={item} settings={settings} />

            {/* Meta + Action Buttons (Like, Save, Share) */}
            <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-b border-gray-200 dark:border-zinc-800">
              <div className="text-xs text-gray-500 dark:text-zinc-400">
                {formatViews(item.views)} views • {timeAgo(item.created_at)}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={handleLike}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                    liked
                      ? "bg-red-600 text-white"
                      : "bg-gray-200 dark:bg-zinc-800 hover:bg-gray-300 dark:hover:bg-zinc-700"
                  }`}
                >
                  <ThumbsUp className="w-3.5 h-3.5" /> {formatViews(likesCount)}
                </button>

                <button
                  onClick={handleSave}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                    saved
                      ? "bg-red-600 text-white"
                      : "bg-gray-200 dark:bg-zinc-800 hover:bg-gray-300 dark:hover:bg-zinc-700"
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${saved ? "fill-white" : ""}`} />
                  {saved ? "Saved" : "Save"}
                </button>

                {/* One-Touch Share Buttons */}
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(shareText + " " + shareUrl)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1.5 rounded-full text-xs font-semibold bg-green-600 text-white"
                >
                  WA
                </a>
                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1.5 rounded-full text-xs font-semibold bg-sky-500 text-white"
                >
                  TG
                </a>
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1.5 rounded-full text-xs font-semibold bg-blue-600 text-white"
                >
                  FB
                </a>
                <button
                  onClick={copyLink}
                  className="p-1.5 rounded-full bg-gray-200 dark:bg-zinc-800"
                  title="Copy Link"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Share2 className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* Description */}
            {item.description && (
              <p className="text-sm text-gray-700 dark:text-zinc-300 whitespace-pre-line leading-relaxed">
                {item.description}
              </p>
            )}

            {/* Similar Videos */}
            {similar.length > 0 && (
              <section className="pt-6">
                <div className="flex items-center gap-2 mb-3">
                  <span className="w-1 h-5 bg-red-600 rounded-full" />
                  <h2 className="text-base font-bold">Similar Videos</h2>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {similar.map((vid) => (
                    <VideoCard key={vid.id} item={vid} settings={settings} />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
