"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Menu, X, Search, Home, Film, Image as ImageIcon,
  Heart, MessageSquarePlus, Sun, Moon, Megaphone
} from "lucide-react";
import { supabase } from "@/lib/supabase";

export default function Header({
  activeTab = "home",
  onTabChange,
  searchQuery = "",
  onSearchChange,
  settings,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [isDark, setIsDark] = useState(true);
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestText, setRequestText] = useState("");
  const [reqStatus, setReqStatus] = useState("");

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  const toggleTheme = () => {
    const html = document.documentElement;
    if (html.classList.contains("dark")) {
      html.classList.remove("dark");
      localStorage.setItem("eagle_theme", "light");
      setIsDark(false);
    } else {
      html.classList.add("dark");
      localStorage.setItem("eagle_theme", "dark");
      setIsDark(true);
    }
  };

  const handleNav = (tab) => {
    setMenuOpen(false);
    if (onTabChange) {
      onTabChange(tab);
    } else {
      window.location.href = `/?tab=${tab}`;
    }
  };

  const submitRequest = async (e) => {
    e.preventDefault();
    if (!requestText.trim()) return;
    setReqStatus("sending");
    const { error } = await supabase
      .from("video_requests")
      .insert([{ request_text: requestText.trim() }]);
    if (!error) {
      setReqStatus("sent");
      setRequestText("");
      setTimeout(() => {
        setRequestOpen(false);
        setReqStatus("");
      }, 1500);
    } else {
      setReqStatus("error");
    }
  };

  return (
    <>
      {/* Notice Banner */}
      {settings?.notice_enabled && settings?.notice_text && (
        <div className="bg-red-600 text-white text-xs sm:text-sm py-2 px-4 flex items-center justify-center gap-2 font-medium">
          <Megaphone className="w-4 h-4 shrink-0" />
          <span className="truncate">{settings.notice_text}</span>
        </div>
      )}

      {/* Main Header */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#0a0a0a]/95 backdrop-blur border-b border-gray-200 dark:border-zinc-800">
        <div className="max-w-5xl mx-auto px-3 h-14 flex items-center justify-between gap-2">
          {/* Left: Menu Icon + Site Name */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMenuOpen(true)}
              className="p-2 -ml-1 rounded-lg hover:bg-gray-100 dark:hover:bg-zinc-800"
              aria-label="Menu"
            >
              <Menu className="w-6 h-6" />
            </button>
            <Link
              href="/"
              onClick={() => onTabChange && onTabChange("home")}
              className="text-xl font-extrabold tracking-tight flex items-center gap-1"
            >
              <span>EAGLE</span>
              <span className="bg-red-600 text-white px-1.5 py-0.5 rounded text-sm">
                HUB
              </span>
            </Link>
          </div>

          {/* Right: Search Icon */}
          <button
            onClick={() => setSearchOpen(!searchOpen)}
            className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-zinc-800"
            aria-label="Search"
          >
            {searchOpen ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
          </button>
        </div>

        {/* Expandable Search Bar */}
        {searchOpen && (
          <div className="max-w-5xl mx-auto px-3 pb-3">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                if (onSearchChange) {
                  onSearchChange(e.target.value);
                } else {
                  window.location.href = `/?q=${encodeURIComponent(e.target.value)}`;
                }
              }}
              placeholder="Search videos or photos..."
              autoFocus
              className="w-full px-4 py-2.5 rounded-xl bg-gray-100 dark:bg-zinc-900 border border-gray-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-red-500"
            />
          </div>
        )}
      </header>

      {/* Slide-out Side Menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[80vw] bg-white dark:bg-[#111] h-full p-5 flex flex-col justify-between shadow-2xl z-10">
            <div>
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-gray-200 dark:border-zinc-800">
                <span className="text-lg font-extrabold flex items-center gap-1">
                  EAGLE <span className="bg-red-600 text-white px-1.5 py-0.5 rounded text-xs">HUB</span>
                </span>
                <button
                  onClick={() => setMenuOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-zinc-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="space-y-1.5">
                {[
                  { id: "home", label: "Home", icon: Home },
                  { id: "videos", label: "Videos", icon: Film },
                  { id: "photos", label: "Photos", icon: ImageIcon },
                  { id: "saved", label: "Saved / Watch Later", icon: Heart },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => handleNav(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition ${
                        active
                          ? "bg-red-600 text-white"
                          : "hover:bg-gray-100 dark:hover:bg-zinc-800/80"
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      {item.label}
                    </button>
                  );
                })}

                <button
                  onClick={() => {
                    setMenuOpen(false);
                    setRequestOpen(true);
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium hover:bg-gray-100 dark:hover:bg-zinc-800/80"
                >
                  <MessageSquarePlus className="w-5 h-5 text-red-500" />
                  Request Video
                </button>
              </nav>
            </div>

            {/* Theme Toggle */}
            <div className="pt-4 border-t border-gray-200 dark:border-zinc-800">
              <button
                onClick={toggleTheme}
                className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl bg-gray-100 dark:bg-zinc-900 text-sm font-medium"
              >
                <span className="flex items-center gap-2.5">
                  {isDark ? <Moon className="w-4 h-4 text-red-500" /> : <Sun className="w-4 h-4 text-amber-500" />}
                  {isDark ? "Dark Theme" : "Light Theme"}
                </span>
                <span className="text-xs px-2 py-0.5 rounded bg-gray-200 dark:bg-zinc-800">
                  Switch
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Request Video Modal */}
      {requestOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-[#161616] rounded-2xl p-5 border border-gray-200 dark:border-zinc-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-base">Request a Video</h3>
              <button onClick={() => setRequestOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={submitRequest} className="space-y-3">
              <textarea
                rows={3}
                value={requestText}
                onChange={(e) => setRequestText(e.target.value)}
                placeholder="මොන වගේ video එකක්ද ඕන? මෙතන ලියලා එවන්න..."
                className="w-full p-3 rounded-xl bg-gray-100 dark:bg-zinc-900 border border-gray-300 dark:border-zinc-700 text-sm focus:outline-none focus:border-red-500"
                required
              />
              <button
                type="submit"
                disabled={reqStatus === "sending"}
                className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm transition"
              >
                {reqStatus === "sending"
                  ? "Sending..."
                  : reqStatus === "sent"
                  ? "Request Sent! ✓"
                  : "Send Request"}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
