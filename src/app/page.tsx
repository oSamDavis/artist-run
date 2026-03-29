"use client";

import Image from "next/image";
import { Search, Disc3, Mic2, ExternalLink, Calendar, Loader2, AlertTriangle } from "lucide-react";
import { useState, useEffect } from "react";
import type { SearchResponse, SpotifyTrack } from "./types";

export default function Home() {
  const [artist, setArtist] = useState("");
  const [year, setYear] = useState(new Date().getFullYear().toString());
  const [loading, setLoading] = useState(false);
  const [slowLoading, setSlowLoading] = useState(false);
  const [data, setData] = useState<SearchResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loading) {
      setSlowLoading(false);
      return;
    }
    const timer = setTimeout(() => setSlowLoading(true), 3000);
    return () => clearTimeout(timer);
  }, [loading]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!artist.trim()) return;

    setLoading(true);
    setError("");
    setData(null);

    try {
      const res = await fetch(`/api/spotify?artist=${encodeURIComponent(artist)}&year=${year}`);
      const json = await res.json();

      if (!res.ok) {
        if (res.status === 429) {
          throw new Error("Spotify is busy right now. Please wait a minute and try again.");
        }
        throw new Error(json.error || "Failed to fetch data");
      }

      setData(json);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-black text-white selection:bg-[#1DB954] selection:text-black">
      {/* Background gradients */}
      <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] rounded-full bg-[#1DB954] opacity-10 blur-[150px]" />
        <div className="absolute bottom-[-20%] right-[-10%] w-[60%] h-[60%] rounded-full bg-[#1DB954] opacity-5 blur-[150px]" />
      </div>

      <main className="relative z-10 container mx-auto px-4 py-8 md:py-16 max-w-5xl">
        {/* Header Section */}
        <header className="text-center mb-16 space-y-6 animate-in fade-in slide-in-from-bottom-8 duration-1000">
          <div className="flex items-center justify-center gap-3 text-[#1DB954] mb-4">
            <Disc3 size={40} className="animate-spin-slow" style={{ animationDuration: '4s' }} />
            <h1 className="text-4xl md:text-6xl font-black tracking-tighter">
              Artist<span className="text-white">Run</span>
            </h1>
          </div>
          <p className="text-gray-400 text-lg md:text-xl max-w-2xl mx-auto font-light">
            Discover every single and feature a specific artist dropped in a given year. No albums, just the run.
          </p>
        </header>

        {/* Search Section */}
        <div className="max-w-2xl mx-auto bg-white/5 border border-white/10 p-2 rounded-full backdrop-blur-md mb-16 shadow-2xl">
          <form onSubmit={handleSearch} className="flex items-center gap-2">
            <div className="relative flex-1 flex items-center">
              <Mic2 className="absolute left-4 text-gray-400 w-5 h-5 pointer-events-none" />
              <input
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="Search an artist (e.g. Drake, The Weeknd)..."
                className="w-full bg-transparent border-none py-4 pl-12 pr-4 text-white focus:outline-none focus:ring-0 placeholder:text-gray-500 rounded-full"
                required
              />
            </div>

            <div className="h-8 w-px bg-white/10 mx-2 hidden sm:block"></div>

            <div className="relative w-28 sm:w-32 flex items-center border-l sm:border-none border-white/10 pl-3 sm:pl-0">
              <Calendar className="absolute left-3 text-gray-400 w-4 h-4 pointer-events-none hidden sm:block" />
              <input
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                min="1900"
                max={new Date().getFullYear()}
                className="w-full bg-transparent border-none py-4 sm:pl-10 pr-4 text-white focus:outline-none focus:ring-0 placeholder:text-gray-500 text-center sm:text-left"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="bg-[#1DB954] hover:bg-[#1ed760] text-black font-bold rounded-full py-4 px-8 transition-all duration-300 transform hover:scale-105 active:scale-95 disabled:opacity-70 disabled:hover:scale-100 flex items-center gap-2 shadow-[0_0_20px_rgba(29,185,84,0.3)] hover:shadow-[0_0_30px_rgba(29,185,84,0.5)]"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Search className="w-5 h-5" />}
              <span className="hidden sm:inline">{loading ? 'Searching...' : 'Search'}</span>
            </button>
          </form>
        </div>

        {/* Slow loading indicator */}
        {loading && slowLoading && (
          <div className="text-center mb-8 animate-in fade-in duration-500">
            <p className="text-gray-400 text-sm">This may take a moment for popular artists...</p>
          </div>
        )}

        {/* Error States */}
        {error && (
          <div className="text-center p-8 bg-red-500/10 border border-red-500/20 rounded-2xl max-w-2xl mx-auto backdrop-blur-sm animate-in fade-in zoom-in-95">
            <p className="text-red-400 font-medium">{error}</p>
          </div>
        )}

        {/* Results Section */}
        {data && data.artist && (
          <div className="space-y-12 animate-in fade-in slide-in-from-bottom-8 duration-700">
            {/* Partial results banner */}
            {data.partial && (
              <div className="flex items-center gap-3 p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-2xl max-w-2xl mx-auto backdrop-blur-sm">
                <AlertTriangle className="w-5 h-5 text-yellow-400 shrink-0" />
                <p className="text-yellow-400 text-sm">Some tracks may be missing due to API limits. Try searching again later for complete results.</p>
              </div>
            )}

            {/* Artist Header */}
            <div className="flex flex-col md:flex-row items-center gap-8 bg-white/5 border border-white/10 p-8 rounded-3xl backdrop-blur-md">
              {data.artist.images?.[0] && (
                <div className="relative w-40 h-40 md:w-48 md:h-48 rounded-full overflow-hidden border-4 border-[#1DB954]/30 shadow-2xl shrink-0 group">
                  <Image
                    src={data.artist.images[0].url}
                    alt={data.artist.name}
                    fill
                    className="object-cover transition-transform duration-700 group-hover:scale-110"
                    unoptimized
                  />
                  <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent transition-colors duration-500" />
                </div>
              )}
              <div className="text-center md:text-left space-y-4">
                <div className="inline-block px-3 py-1 bg-[#1DB954]/10 text-[#1DB954] rounded-full text-sm font-semibold tracking-wider uppercase border border-[#1DB954]/20">
                  {data.year} Run
                </div>
                <h2 className="text-4xl md:text-5xl font-bold tracking-tight">{data.artist.name}</h2>
                <div className="flex items-center justify-center md:justify-start gap-4 text-gray-400">
                  <p>{data.artist.followers?.total?.toLocaleString()} followers</p>
                  <span>•</span>
                  <p>{data.releases.length} tracks found</p>
                </div>
              </div>
            </div>

            {/* Tracks Details */}
            {data.releases.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {data.releases.map((track: SpotifyTrack, idx: number) => {
                  const isFeature = track.album_group === 'appears_on';
                  const releaseDate = new Date(track.release_date).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric'
                  });

                  return (
                    <a
                      href={track.external_urls?.spotify}
                      target="_blank"
                      rel="noopener noreferrer"
                      key={track.id + idx}
                      className="group relative flex items-center gap-4 bg-white/5 hover:bg-white/10 border border-white/5 hover:border-white/20 p-4 rounded-2xl transition-all duration-300 hover:shadow-xl hover:-translate-y-1"
                      style={{ animationDelay: `${idx * 100}ms` }}
                    >
                      {track.images?.[0] && (
                        <div className="relative w-20 h-20 rounded-xl overflow-hidden shrink-0 shadow-lg">
                          <Image
                            src={track.images[0].url}
                            alt={track.name}
                            fill
                            className="object-cover group-hover:scale-105 transition-transform duration-500"
                            unoptimized
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center">
                            <ExternalLink className="text-white w-6 h-6" />
                          </div>
                        </div>
                      )}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-sm ${
                            isFeature
                              ? 'bg-blue-500/20 text-blue-400'
                              : track.album_group === 'album'
                              ? 'bg-purple-500/20 text-purple-400'
                              : 'bg-green-500/20 text-green-400'
                          }`}>
                            {isFeature ? 'Feature' : track.album_group === 'album' ? 'Album' : 'Single'}
                          </span>
                          <span className="text-xs text-gray-500 font-medium">{releaseDate}</span>
                        </div>
                        <h3 className="font-bold text-lg truncate group-hover:text-[#1DB954] transition-colors">{track.name}</h3>
                        <p className="text-sm text-gray-400 truncate">
                          {track.artists.map((a) => a.name).join(', ')}
                        </p>
                        {track.album_name && !isFeature && track.album_group === 'album' && (
                          <p className="text-xs text-gray-600 truncate mt-0.5">{track.album_name}</p>
                        )}
                        {isFeature && track.album_name && (
                          <p className="text-xs text-gray-600 truncate mt-0.5">{track.album_name}</p>
                        )}
                      </div>
                    </a>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-24 bg-white/5 border border-white/10 rounded-3xl backdrop-blur-sm">
                 <Disc3 className="w-16 h-16 text-gray-600 mx-auto mb-6" />
                <h3 className="text-2xl font-bold mb-2">No tracks found</h3>
                <p className="text-gray-400 max-w-md mx-auto">
                  We could not find any singles or features for {data.artist.name} in {data.year}. They might have taken the year off or focused solely on albums.
                </p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
