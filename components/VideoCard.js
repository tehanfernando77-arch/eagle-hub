"use client";
import { useRouter } from "next/navigation";
import { formatViews, timeAgo, triggerAdsterra } from "@/lib/utils";

export function VideoCard({ item, settings, onPhotoClick, isHorizontal = false }) {
  const router = useRouter();

  const handleClick = (e) => {
    e.preventDefault();
    const adOpened = triggerAdsterra(item.id, settings);
    if (adOpened) return; // පළවෙනි Click එකේදී Ad එක විතරයි Open වෙන්නේ

    if (item.media_type === "photo" && onPhotoClick) {
      onPhotoClick(item);
    } else {
      router.push(`/watch/${item.id}`);
    }
  };

  return (
    <div
      onClick={handleClick}
      className={`cursor-pointer group ${
        isHorizontal ? "w-64 sm:w-72 shrink-0" : "w-full"
      }`}
    >
      {/* Thumbnail Box */}
      <div className="relative aspect-video rounded-xl overflow-hidden bg-gray-200 dark:bg-zinc-900">
        <img
          src={item.thumbnail_url || item.media_url}
          alt={item.title}
          loading="lazy"
          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
        />

        {/* Top-left Red Quality Badge */}
        {item.quality && (
          <span className="absolute top-2 left-2 bg-red-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
            {item.quality}
          </span>
        )}

        {/* Bottom-right Duration (Videos only) */}
        {item.media_type === "video" && item.duration && (
          <span className="absolute bottom-2 right-2 bg-black/80 text-white text-[11px] font-semibold px-1.5 py-0.5 rounded">
            {item.duration}
          </span>
        )}
      </div>

      {/* Info Below Thumbnail */}
      <div className="mt-2 px-0.5">
        <h3 className="text-xs sm:text-sm font-semibold line-clamp-2 leading-snug group-hover:text-red-500 transition">
          {item.title}
        </h3>
        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-zinc-400">
          <span>{formatViews(item.views)} views</span>
          <span>•</span>
          <span>{timeAgo(item.created_at)}</span>
        </div>
      </div>
    </div>
  );
}

export function SkeletonGrid({ count = 6 }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="animate-pulse">
          <div className="aspect-video rounded-xl bg-gray-300 dark:bg-zinc-800" />
          <div className="h-3 bg-gray-300 dark:bg-zinc-800 rounded mt-2 w-5/6" />
          <div className="h-2.5 bg-gray-200 dark:bg-zinc-900 rounded mt-1.5 w-1/2" />
        </div>
      ))}
    </div>
  );
}
