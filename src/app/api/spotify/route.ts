import { NextResponse } from 'next/server';
import type { SpotifyTrack, SearchResponse } from '../../types';

const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;

// --- Token cache ---
let cachedToken: { token: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.token;
  }

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: 'Basic ' + Buffer.from(SPOTIFY_CLIENT_ID + ':' + SPOTIFY_CLIENT_SECRET).toString('base64'),
    },
    body: 'grant_type=client_credentials',
  });

  const data = await res.json();
  if (!data.access_token) throw new Error('SPOTIFY_AUTH_FAILED');

  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000, // refresh 60s early
  };
  return cachedToken.token;
}

// --- Results cache ---
const resultsCache = new Map<string, { data: SearchResponse; timestamp: number }>();
const CACHE_TTL = 30 * 60 * 1000; // 30 minutes
const CACHE_MAX = 100;

function getCached(key: string): SearchResponse | null {
  const entry = resultsCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL) {
    resultsCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCache(key: string, data: SearchResponse) {
  if (resultsCache.size >= CACHE_MAX) {
    // Evict oldest entry
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [k, v] of resultsCache) {
      if (v.timestamp < oldestTime) {
        oldestTime = v.timestamp;
        oldestKey = k;
      }
    }
    if (oldestKey) resultsCache.delete(oldestKey);
  }
  resultsCache.set(key, { data, timestamp: Date.now() });
}

// --- Throttled fetch with retry ---
let lastRequestTime = 0;
const THROTTLE_MS = 150;

async function spotifyFetch(url: string, headers: Record<string, string>): Promise<Response> {
  const now = Date.now();
  const elapsed = now - lastRequestTime;
  if (elapsed < THROTTLE_MS) {
    await new Promise(r => setTimeout(r, THROTTLE_MS - elapsed));
  }
  lastRequestTime = Date.now();

  let res = await fetch(url, { headers, cache: 'no-store' });

  if (res.status === 429) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const retryAfter = res.headers.get('retry-after');
      const delay = retryAfter ? Math.min(parseInt(retryAfter, 10) * 1000, 30000) : 2000 * (attempt + 1);
      console.warn(`[ArtistRun] Rate limited. Retry ${attempt + 1}/3 after ${delay}ms...`);
      await new Promise(r => setTimeout(r, delay));
      lastRequestTime = Date.now();
      res = await fetch(url, { headers, cache: 'no-store' });
      if (res.status !== 429) break;
    }
  }

  return res;
}

function normalizeTrackName(name: string) {
  return name.toLowerCase()
    .replace(/\s*-\s*.*$/g, '')
    .replace(/\s*\(.*(?:mixed|edit|radio|clean|remaster|version).*\)\s*/ig, '')
    .replace(/\[.*\]/g, '')
    .trim();
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const artist = searchParams.get('artist');
  const year = searchParams.get('year') || new Date().getFullYear().toString();

  if (!artist) {
    return NextResponse.json({ error: 'Artist is required' }, { status: 400 });
  }

  // Check cache
  const cacheKey = `${artist.toLowerCase().trim()}:${year}`;
  const cached = getCached(cacheKey);
  if (cached) {
    console.log(`[ArtistRun] Cache hit for "${artist}" ${year}`);
    return NextResponse.json(cached);
  }

  try {
    const accessToken = await getAccessToken();
    const headers = { Authorization: `Bearer ${accessToken}` };

    // Search for artist
    const searchRes = await spotifyFetch(
      `https://api.spotify.com/v1/search?q=${encodeURIComponent(artist)}&type=artist&limit=1`,
      headers
    );

    if (searchRes.status === 429) {
      return NextResponse.json({ error: 'Spotify is busy right now. Please try again in a few minutes.' }, { status: 429 });
    }

    const searchData = await searchRes.json();
    const artistItem = searchData.artists?.items?.[0];

    if (!artistItem) {
      const result: SearchResponse = { artist: null, releases: [], year, source: 'spotify', partial: false };
      return NextResponse.json(result);
    }

    const artistId = artistItem.id;
    const artistName = artistItem.name;

    // Merged pagination: album,single,appears_on in one loop
    const releases: any[] = [];
    let url: string | null = `https://api.spotify.com/v1/artists/${artistId}/albums?include_groups=album,single,appears_on&limit=10`;
    let safety = 0;
    let rateLimitedDuringPagination = false;

    while (url && safety < 20) {
      safety++;
      const res = await spotifyFetch(url, headers);

      if (res.status === 429) {
        console.warn('[ArtistRun] Rate limited during pagination, continuing with what we have.');
        rateLimitedDuringPagination = true;
        break;
      }

      if (!res.ok) {
        const errBody = await res.text();
        console.error(`[ArtistRun] Pagination fetch failed: ${res.status}`, errBody);
        console.error(`[ArtistRun] Pagination URL was: ${url}`);
        break;
      }

      const data = await res.json();
      if (!data.items?.length) break;
      releases.push(...data.items);

      console.log(`[ArtistRun] Pagination batch ${safety}: ${data.items.length} items, total so far: ${releases.length}`);
      for (const item of data.items) {
        console.log(`  ${item.release_date} | ${item.name} | type=${item.album_type}`);
      }

      const allOlder = data.items.every((item: any) => {
        const itemYear = item.release_date?.substring(0, 4);
        return itemYear && itemYear < year;
      });

      if (allOlder) {
        console.log(`[ArtistRun] All items in batch older than ${year}. Stopping pagination.`);
        break;
      }

      url = data.next;
    }

    // Filter to target year and deduplicate by album ID
    const releasesThisYear = Array.from(
      new Map(
        releases
          .filter((r: any) => r.release_date?.startsWith(year))
          .map((r: any) => [r.id, r])
      ).values()
    );

    console.log(`[ArtistRun] Total releases fetched: ${releases.length}, matching ${year}: ${releasesThisYear.length}`);
    if (releases.length > 0) {
      console.log(`[ArtistRun] Sample release dates: ${releases.slice(0, 5).map((r: any) => r.release_date).join(', ')}`);
    }

    if (releasesThisYear.length === 0) {
      return NextResponse.json({
        artist: artistItem, releases: [], year, source: 'spotify', partial: rateLimitedDuringPagination,
        _debug: { totalFetched: releases.length, sampleDates: releases.slice(0, 10).map((r: any) => r.release_date), rateLimitedDuringPagination }
      });
    }

    // Derive album_group: if the artist isn't listed on the album, it's "appears_on"
    // Otherwise use album_type (album/single)
    const albumGroupMap = new Map(releasesThisYear.map((r: any) => {
      const isOwnRelease = r.artists?.some((a: any) => a.id === artistId || a.name === artistName);
      const group = isOwnRelease ? (r.album_type || 'album') : 'appears_on';
      return [r.id, group];
    }));
    const allTracks: SpotifyTrack[] = [];
    let rateLimitedDuringBatch = false;

    // Fetch each album individually (batch /v1/albums endpoint is restricted)
    for (const release of releasesThisYear) {
      const res = await spotifyFetch(`https://api.spotify.com/v1/albums/${release.id}`, headers);

      if (res.status === 429) {
        console.warn('[ArtistRun] Rate limited during album fetch, returning partial results.');
        rateLimitedDuringBatch = true;
        break;
      }

      if (!res.ok) {
        console.error(`[ArtistRun] Album fetch failed for ${release.id}: ${res.status}`);
        continue;
      }

      const album = await res.json();
      if (!album?.tracks?.items) continue;

      const albumGroup = albumGroupMap.get(album.id) || 'album';
      let tracks = album.tracks.items;

      // For appears_on albums, only include tracks the artist is actually on
      if (albumGroup === 'appears_on') {
        tracks = tracks.filter((t: any) =>
          t.artists?.some((a: any) => a.id === artistId || a.name === artistName)
        );
      }

      for (const track of tracks) {
        allTracks.push({
          id: track.id,
          name: track.name,
          artists: track.artists,
          external_urls: track.external_urls,
          duration_ms: track.duration_ms,
          explicit: track.explicit,
          images: album.images,
          release_date: album.release_date,
          album_group: albumGroup,
          album_name: album.name,
        });
      }
    }

    // Deduplicate
    const uniqueTracksMap = new Map<string, SpotifyTrack>();
    for (const t of allTracks) {
      const normalizedName = normalizeTrackName(t.name);
      if (!uniqueTracksMap.has(normalizedName)) {
        uniqueTracksMap.set(normalizedName, t);
      } else {
        const existing = uniqueTracksMap.get(normalizedName)!;
        const weight = (group: string) => group === 'single' ? 3 : group === 'album' ? 2 : 1;
        if (weight(t.album_group) > weight(existing.album_group)) {
          uniqueTracksMap.set(normalizedName, t);
        }
      }
    }

    const uniqueTracks = Array.from(uniqueTracksMap.values());
    uniqueTracks.sort((a, b) => new Date(b.release_date).getTime() - new Date(a.release_date).getTime());

    const partial = rateLimitedDuringPagination || rateLimitedDuringBatch;
    const result: SearchResponse = {
      artist: artistItem,
      releases: uniqueTracks,
      year,
      source: 'spotify',
      partial,
    };

    setCache(cacheKey, result);
    console.log(`[ArtistRun] Returning ${uniqueTracks.length} tracks for ${artistName} in ${year}${partial ? ' (partial)' : ''}`);
    return NextResponse.json(result);

  } catch (error: any) {
    if (error.message === 'SPOTIFY_AUTH_FAILED') {
      console.error('[ArtistRun] Spotify auth failed.');
      return NextResponse.json({ error: 'Spotify auth failed.' }, { status: 500 });
    }
    console.error('API error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
