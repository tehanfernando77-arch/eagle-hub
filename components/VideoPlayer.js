"use client";
import { useRef, useState, useEffect } from "react";
import { Play, Pause, Download, Maximize, Minimize } from "lucide-react";
import { triggerAdsterra, saveWatchProgress, getContinueWatching } from "@/lib/utils";
import { supabase } from "@/lib/supabase";

export default function VideoPlayer({ item, settings }) {
  const videoRef = useRef(null);
  const containerRef = useRef(null);
  const lastTapRef = useRef(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [skipFeedback, setSkipFeedback] = useState("");

  useEffect(() => {
    const saved = getContinueWatching()[item.id];
    if (saved?.currentTime && videoRef.current) {
      videoRef.current.currentTime = saved.currentTime;
    }
  }, [item.id]);

  const formatTime = (sec) => {
    if (!sec || isNaN(sec)) return "00:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;

    if (!isPlaying) {
      const adOpened = triggerAdsterra(`play_${item.id}`, settings);
      if (adOpened) return;
      video.play();
      setIsPlaying(true);
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const handleVideoTap = (e) => {
    const now = Date.now();
    const rect = containerRef.current.getBoundingClientRect();
    const tapX = e.clientX - rect.left;

    if (now - lastTapRef.current < 300 && videoRef.current) {
      if (tapX > rect.width / 2) {
        videoRef.current.currentTime = Math.min(duration, videoRef.current.currentTime + 10);
        setSkipFeedback("+10s »");
      } else {
        videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
        setSkipFeedback("« -10s");
      }
      setTimeout(() => setSkipFeedback(""), 700);
    } else {
      togglePlay();
    }
    lastTapRef.current = now;
  };

  const handleSeek = (e) => {
    const val = Number(e.target.value);
    if (videoRef.current) {
      videoRef.current.currentTime = val;
      setCurrentTime(val);
    }
  };

  const handleDownload = async (e) => {
    e.stopPropagation();
    const adOpened = triggerAdsterra(`dl_${item.id}`, settings);
    if (adOpened) return;

    // Analytics record කිරීම
    supabase.from("analytics_events").insert([{ media_id: item.id, event_type: "download" }]).then();
    supabase
      .from("media_items")
      .update({ downloads: (item.downloads || 0) + 1 })
      .eq("id", item.id)
      .then();

    const a = document.createElement("a");
    a.href = item.media_url;
    a.download = `${item.title || "video"}.mp4`;
    a.target = "_blank";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const toggleFullscreen = (e) => {
    e.stopPropagation();
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full aspect-video bg-black rounded-xl overflow-hidden select-none group"
    >
      <video
        ref={videoRef}
        src={item.media_url}
        poster={item.thumbnail_url}
        playsInline
        onClick={handleVideoTap}
        onLoadedMetadata={(e) => setDuration(e.target.duration)}
        onTimeUpdate={(e) => {
          const t = e.target.currentTime;
          setCurrentTime(t);
          saveWatchProgress(item.id, t, e.target.duration);
        }}
        onEnded={() => setIsPlaying(false)}
        className="w-full h-full object-contain cursor-pointer"
      />

      {/* Subtle Corner Watermark */}
      <div className="pointer-events-none absolute top-3 right-3 text-white/35 text-xs font-extrabold tracking-wider">
        EAGLE HUB
      </div>

      {/* Double-Tap Skip Feedback */}
      {skipFeedback && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="bg-black/70 text-white px-4 py-2 rounded-full text-sm font-bold">
            {skipFeedback}
          </span>
        </div>
      )}

      {/* Center Big Play Button */}
      {!isPlaying && (
        <button
          onClick={togglePlay}
          className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-red-600/90 hover:bg-red-600 text-white flex items-center justify-center shadow-lg transition transform hover:scale-105"
          aria-label="Play"
        >
          <Play className="w-8 h-8 fill-white ml-1" />
        </button>
      )}

      {/* Bottom Controls Bar */}
      <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-3 pb-2.5 pt-6 flex items-center gap-3 text-white">
        <button onClick={togglePlay} className="hover:text-red-500">
          {isPlaying ? <Pause className="w-5 h-5 fill-white" /> : <Play className="w-5 h-5 fill-white" />}
        </button>

        <input
          type="range"
          min={0}
          max={duration || 0}
          value={currentTime}
          onChange={handleSeek}
          className="flex-1 h-1 accent-red-600 cursor-pointer"
        />

        <span className="text-xs font-mono shrink-0">{formatTime(currentTime)}</span>

        <button onClick={handleDownload} title="Download" className="hover:text-red-500">
          <Download className="w-5 h-5" />
        </button>

        <button onClick={toggleFullscreen} title="Fullscreen" className="hover:text-red-500">
          {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
        </button>
      </div>
    </div>
  );
}
