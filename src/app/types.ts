export interface SpotifyImage {
  url: string;
  height: number;
  width: number;
}

export interface SpotifyArtist {
  id: string;
  name: string;
  images: SpotifyImage[];
  followers?: {
    total: number;
  };
  external_urls?: {
    spotify: string;
  };
}

export interface SpotifyRelease {
  id: string;
  name: string;
  release_date: string;
  album_group: string;
  images: SpotifyImage[];
  artists: { name: string }[];
  external_urls?: {
    spotify: string;
  };
}

export interface SpotifyTrack {
  id: string;
  name: string;
  artists: { id?: string; name: string }[];
  external_urls?: { spotify: string };
  duration_ms: number;
  explicit: boolean;
  images: SpotifyImage[];
  release_date: string;
  album_group: string;
  album_name: string;
}

export interface SearchResponse {
  artist: SpotifyArtist | null;
  releases: SpotifyTrack[];
  year: string;
  source: string;
  partial: boolean;
}
