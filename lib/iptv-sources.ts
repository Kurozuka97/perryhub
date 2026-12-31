import { GUIDE_SOURCE } from './iptv-guide.ts'

export interface IPTVSource {
  id: string
  label: string
  url: string
}

export const IPTV_SOURCES: IPTVSource[] = [
  {
    id: 'iptv-org',
    label: 'IPTV-Org (Global)',
    url: 'https://iptv-org.github.io/iptv/index.m3u',
  },
  {
    id: 'free-tv',
    label: 'Free-TV (HD Only)',
    url: 'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8',
  },
  {
    id: 'pluto-tv',
    label: GUIDE_SOURCE,
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plutotv_us.m3u',
  },
  {
    id: 'samsung-tv-plus',
    label: 'Samsung TV Plus (200+ channels)',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/samsungtvplus_us.m3u',
  },
  {
    id: 'plex-tv',
    label: 'Plex TV Live Channels',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plex_us.m3u',
  },
  {
    id: 'roku-channel',
    label: 'Roku Channel (300+ channels)',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/roku_all.m3u',
  },
  {
    id: 'vizio-tv',
    label: 'Vizio TV (Kids, News, Food)',
    url: 'https://www.apsattv.com/vizio.m3u',
  },
  {
    id: 'xiaomi-tv',
    label: 'Xiaomi TV+ (250+ channels)',
    url: 'https://www.apsattv.com/xiaomi.m3u',
  },
  {
    id: 'distrotv',
    label: 'DistroTV (250+ channels)',
    url: 'https://www.apsattv.com/distro.m3u',
  },
  {
    id: 'local-now',
    label: 'Local Now (News, Weather, Lifestyle)',
    url: 'https://www.apsattv.com/localnow.m3u',
  },
  {
    id: 'lg-channels',
    label: 'LG Channels (1,000+ channels)',
    url: 'https://www.apsattv.com/lg.m3u',
  },
  {
    id: 'tablo',
    label: 'Tablo (150+ channels)',
    url: 'https://www.apsattv.com/tablo.m3u',
  },
  {
    id: 'fire-tv',
    label: 'Fire TV (50 channels)',
    url: 'https://www.apsattv.com/firetv.m3u',
  },
  {
    id: 'redbox-tv',
    label: 'Redbox TV',
    url: 'https://www.apsattv.com/redbox.m3u',
  },
  {
    id: 'xumo',
    label: 'Xumo (350+ channels)',
    url: 'https://www.apsattv.com/xumo.m3u',
  },
  {
    id: 'news-channels',
    label: 'News Channels',
    url: 'https://iptv-org.github.io/iptv/categories/news.m3u',
  },
  {
    id: 'sports-channels',
    label: 'Sports Channels',
    url: 'https://iptv-org.github.io/iptv/categories/sports.m3u',
  },
  {
    id: 'movie-channels',
    label: 'Movie Channels',
    url: 'https://iptv-org.github.io/iptv/categories/movies.m3u',
  },
  {
    id: 'music-channels',
    label: 'Music Channels',
    url: 'https://iptv-org.github.io/iptv/categories/music.m3u',
  },
  {
    id: 'documentary-channels',
    label: 'Documentary Channels',
    url: 'https://iptv-org.github.io/iptv/categories/documentary.m3u',
  },
  {
    id: 'entertainment-channels',
    label: 'Entertainment Channels',
    url: 'https://iptv-org.github.io/iptv/categories/entertainment.m3u',
  },
]

// Guard against accidental duplicate ids/urls sneaking back in.
export const UNIQUE_IPTV_SOURCES = IPTV_SOURCES.filter(
  (source, index, all) =>
    all.findIndex((other) => other.id === source.id) === index &&
    all.findIndex((other) => other.url === source.url) === index,
)
