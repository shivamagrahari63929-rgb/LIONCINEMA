import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Database,
  Film,
  FolderTree,
  Globe,
  HardDrive,
  Languages,
  LayoutDashboard,
  Megaphone,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  Tv,
  UploadCloud,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AdEvent,
  AdFormat,
  AdPlacement,
  Advertisement,
  AuditLog,
  DownloadLog,
  Episode,
  Movie,
  PublicationStatus,
  Series,
  SiteSettings,
  TakedownRequest,
  TaxonomyItem,
  UploadJob,
  UserProfile,
} from '../../types/lioncinema';
import {
  deleteAdvertisementAdmin,
  deleteMovieAdmin,
  deleteTaxonomyAdmin,
  fetchAdminAnalyticsData,
  fetchSeriesEpisodes,
  saveAdvertisementAdmin,
  saveEpisodeAdmin,
  saveMovieAdmin,
  saveSeriesAdmin,
  saveSiteSettingsAdmin,
  saveTaxonomyAdmin,
  seedDemoCatalogToFirestore,
  subscribeActiveAds,
  subscribeAllMoviesAdmin,
  subscribeAllSeriesAdmin,
  subscribeTaxonomy,
  updateTakedownStatusAdmin,
  updateUserPrivatePreferences,
  updateUserRoleOrStatusAdmin,
} from '../../lib/firestoreService';
import { ChunkedUploadEngine } from './ChunkedUploadEngine';

export type AdminSection =
  | 'dashboard'
  | 'upload'
  | 'movies'
  | 'series'
  | 'episodes'
  | 'categories'
  | 'genres'
  | 'languages'
  | 'ads'
  | 'ad_analytics'
  | 'users'
  | 'copyright'
  | 'reports'
  | 'seo'
  | 'settings'
  | 'storage'
  | 'security_logs'
  | 'profile';

interface AdminDashboardProps {
  user: User;
  siteSettings: SiteSettings;
  onSiteSettingsChanged: () => void;
}

const AD_PLACEMENTS: AdPlacement[] = [
  'header_banner',
  'below_navigation',
  'hero_section',
  'between_rows',
  'sidebar',
  'movie_detail',
  'above_player',
  'below_player',
  'footer',
  'mobile_banner',
  'in_content',
];

export function AdminDashboard({
  user,
  siteSettings,
  onSiteSettingsChanged,
}: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>('dashboard');
  const [movies, setMovies] = useState<Movie[]>([]);
  const [seriesList, setSeriesList] = useState<Series[]>([]);
  const [categories, setCategories] = useState<TaxonomyItem[]>([]);
  const [genres, setGenres] = useState<TaxonomyItem[]>([]);
  const [languages, setLanguages] = useState<TaxonomyItem[]>([]);
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [adEvents, setAdEvents] = useState<AdEvent[]>([]);
  const [downloadLogs, setDownloadLogs] = useState<DownloadLog[]>([]);
  const [takedowns, setTakedowns] = useState<TakedownRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [uploadJobs, setUploadJobs] = useState<UploadJob[]>([]);
  const [storageInfo, setStorageInfo] = useState<{
    provider: string;
    totalBytes: number;
    objectCount: number;
    objects: Array<{ key: string; size: number; lastModified: string }>;
  } | null>(null);

  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [movieSearch, setMovieSearch] = useState('');

  // Series / Episode creation forms
  const [newSeriesTitle, setNewSeriesTitle] = useState('');
  const [newSeriesDesc, setNewSeriesDesc] = useState('');
  const [newSeriesOwner, setNewSeriesOwner] = useState('LIONCINEMA Originals');
  const [selectedSeriesId, setSelectedSeriesId] = useState('');
  const [episodesList, setEpisodesList] = useState<Episode[]>([]);
  const [epTitle, setEpTitle] = useState('');
  const [epSeason, setEpSeason] = useState(1);
  const [epNumber, setEpNumber] = useState(1);
  const [epDuration, setEpDuration] = useState(45);
  const [epHls, setEpHls] = useState('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');

  // Taxonomy creation
  const [taxName, setTaxName] = useState('');

  // Ad creation
  const [adTitle, setAdTitle] = useState('');
  const [adAdvertiser, setAdAdvertiser] = useState('');
  const [adPlacement, setAdPlacement] = useState<AdPlacement>('below_navigation');
  const [adFormat, setAdFormat] = useState<AdFormat>('direct');
  const [adDestUrl, setAdDestUrl] = useState('');
  const [adImageUrl, setAdImageUrl] = useState('');
  const [adHtmlContent, setAdHtmlContent] = useState('');
  const [adDimensions, setAdDimensions] = useState('728x90');
  const [adDevice, setAdDevice] = useState<'all' | 'desktop' | 'mobile'>('all');

  // Site Settings form
  const [settingsForm, setSettingsForm] = useState<SiteSettings>(siteSettings);
  const [totpEnabled, setTotpEnabled] = useState(false);

  useEffect(() => {
    setSettingsForm(siteSettings);
  }, [siteSettings]);

  const loadAnalyticsAndStorage = async () => {
    try {
      const data = await fetchAdminAnalyticsData();
      setUsersList(data.users);
      setAdEvents(data.adEvents);
      setDownloadLogs(data.downloadLogs);
      setTakedowns(data.takedowns);
      setAuditLogs(
        [...data.auditLogs].reverse()
      );
      setUploadJobs(data.uploadJobs);
    } catch {
      // Handled by error boundary if critical
    }

    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/storage/objects', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setStorageInfo(await res.json());
      }
    } catch {
      // Ignore storage list error
    }
  };

  useEffect(() => {
    const unsubMovies = subscribeAllMoviesAdmin(setMovies);
    const unsubSeries = subscribeAllSeriesAdmin((list) => {
      setSeriesList(list);
      if (list.length > 0 && !selectedSeriesId) {
        setSelectedSeriesId(list[0].id);
      }
    });
    const unsubCats = subscribeTaxonomy('categories', true, setCategories);
    const unsubGenres = subscribeTaxonomy('genres', true, setGenres);
    const unsubLangs = subscribeTaxonomy('languages', true, setLanguages);
    const unsubAds = subscribeActiveAds(true, setAds);

    loadAnalyticsAndStorage();

    return () => {
      unsubMovies();
      unsubSeries();
      unsubCats();
      unsubGenres();
      unsubLangs();
      unsubAds();
    };
  }, [user]);

  useEffect(() => {
    if (!selectedSeriesId) return;
    fetchSeriesEpisodes(selectedSeriesId, true)
      .then(setEpisodesList)
      .catch(() => setEpisodesList([]));
  }, [selectedSeriesId]);

  const sidebarItems: { id: AdminSection; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'upload', label: 'Upload Movie', icon: <UploadCloud className="w-4 h-4" /> },
    { id: 'movies', label: 'Manage Movies', icon: <Film className="w-4 h-4" /> },
    { id: 'series', label: 'Manage Web Series', icon: <Tv className="w-4 h-4" /> },
    { id: 'episodes', label: 'Manage Episodes', icon: <Plus className="w-4 h-4" /> },
    { id: 'categories', label: 'Categories', icon: <FolderTree className="w-4 h-4" /> },
    { id: 'genres', label: 'Genres', icon: <Tag className="w-4 h-4" /> },
    { id: 'languages', label: 'Languages', icon: <Languages className="w-4 h-4" /> },
    { id: 'ads', label: 'Advertisements', icon: <Megaphone className="w-4 h-4" /> },
    { id: 'ad_analytics', label: 'Ad Analytics', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'users', label: 'User Management', icon: <Users className="w-4 h-4" /> },
    { id: 'copyright', label: 'Copyright Management', icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'reports', label: 'Reports', icon: <Activity className="w-4 h-4" /> },
    { id: 'seo', label: 'SEO Settings', icon: <Globe className="w-4 h-4" /> },
    { id: 'settings', label: 'Website Settings', icon: <Settings className="w-4 h-4" /> },
    { id: 'storage', label: 'Storage Management', icon: <HardDrive className="w-4 h-4" /> },
    { id: 'security_logs', label: 'Security Logs', icon: <ShieldAlert className="w-4 h-4" /> },
    { id: 'profile', label: 'Admin Profile', icon: <UserCheck className="w-4 h-4" /> },
  ];

  const totalViews = movies.reduce((sum, m) => sum + (m.viewCount || 0), 0);
  const totalDownloads =
    movies.reduce((sum, m) => sum + (m.downloadCount || 0), 0) + downloadLogs.length;
  const totalImpressions =
    adEvents.filter((e) => e.eventType === 'impression').length +
    ads.reduce((sum, a) => sum + (a.impressions || 0), 0);
  const totalClicks =
    adEvents.filter((e) => e.eventType === 'click').length +
    ads.reduce((sum, a) => sum + (a.clicks || 0), 0);
  const overallCtr = totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100).toFixed(2) : '0.00';

  const handleSeedDemo = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      await seedDemoCatalogToFirestore(user.uid, user.email);
      setFeedback('Demo catalog, categories, genres, languages, and sample ads synced to Firestore.');
      await loadAnalyticsAndStorage();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Seed failed.');
    } finally {
      setSeeding(false);
    }
  };

  const handleMovieStatusChange = async (m: Movie, status: PublicationStatus) => {
    await saveMovieAdmin(user.uid, user.email, { ...m, publicationStatus: status });
    setFeedback(`Updated "${m.title}" to ${status}.`);
  };

  const handleCreateSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSeriesTitle.trim() || !newSeriesDesc.trim()) return;
    const id = await saveSeriesAdmin(user.uid, user.email, {
      slug: newSeriesTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      title: newSeriesTitle,
      description: newSeriesDesc,
      releaseYear: new Date().getFullYear(),
      seasonsCount: 1,
      genres: ['Drama'],
      languages: ['Hindi'],
      copyrightOwner: newSeriesOwner,
      licenseStatus: 'original',
      publicationStatus: 'published',
      featured: false,
      viewCount: 0,
    });
    setNewSeriesTitle('');
    setNewSeriesDesc('');
    setSelectedSeriesId(id);
    setFeedback('Web Series created in Firestore.');
  };

  const handleCreateEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSeriesId || !epTitle.trim()) return;
    await saveEpisodeAdmin(user.uid, user.email, {
      seriesId: selectedSeriesId,
      seasonNumber: epSeason,
      episodeNumber: epNumber,
      title: epTitle,
      durationMinutes: epDuration,
      hlsStreamUrl: epHls,
      publicationStatus: 'published',
    });
    setEpTitle('');
    setEpisodesList(await fetchSeriesEpisodes(selectedSeriesId, true));
    setFeedback('Episode published to series.');
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adTitle.trim() || !adAdvertiser.trim()) return;
    await saveAdvertisementAdmin(user.uid, user.email, {
      title: adTitle,
      advertiserName: adAdvertiser,
      placement: adPlacement,
      format: adFormat,
      destinationUrl: adDestUrl || undefined,
      imageUrl: adImageUrl || undefined,
      htmlContent: adHtmlContent || undefined,
      dimensions: adDimensions,
      deviceTarget: adDevice,
      active: true,
      impressions: 0,
      clicks: 0,
    });
    setAdTitle('');
    setAdAdvertiser('');
    setAdDestUrl('');
    setAdImageUrl('');
    setAdHtmlContent('');
    setFeedback('Advertisement campaign saved.');
  };

  const handleDeleteVaultObject = async (storageKey: string) => {
    const token = await user.getIdToken();
    const res = await fetch('/api/storage/objects', {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ storageKey }),
    });
    if (res.ok) {
      setFeedback(`Deleted storage object: ${storageKey}`);
      loadAnalyticsAndStorage();
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-6">
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Admin Sidebar */}
        <aside className="lg:w-64 shrink-0 bg-[#151515] border border-white/10 rounded-lg p-3 h-fit">
          <div className="px-3 py-2 mb-2 border-b border-white/10">
            <p className="text-xs font-semibold text-white">LIONCINEMA Admin</p>
            <p className="text-[11px] text-[#A8A8A8] truncate">{user.email}</p>
          </div>
          <nav className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1" aria-label="Admin sidebar">
            {sidebarItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium text-left transition-colors whitespace-nowrap ${
                  section === item.id
                    ? 'bg-[#E50914] text-white'
                    : 'text-[#A8A8A8] hover:text-white hover:bg-[#1C1C1C]'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Admin Workspace */}
        <main className="flex-1 min-w-0 space-y-6">
          {feedback && (
            <div className="p-3.5 rounded-md bg-[#151515] border border-emerald-500/40 text-xs text-emerald-300 flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {feedback}
              </span>
              <button type="button" onClick={() => setFeedback(null)} className="text-white/70 hover:text-white">
                Dismiss
              </button>
            </div>
          )}

          {section === 'dashboard' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-display font-bold text-white">
                    Executive Overview
                  </h1>
                  <p className="text-xs text-[#A8A8A8]">
                    Live Firestore catalog, streaming, advertising, and storage telemetry.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedDemo}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#1C1C1C] hover:bg-white/10 border border-white/15 text-white text-xs font-semibold rounded-md transition-colors whitespace-nowrap"
                >
                  <Database className="w-4 h-4 text-[#E50914]" />
                  {seeding ? 'Syncing Demo Data...' : 'Import Demo Catalog to Firestore'}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Total Movies', val: movies.length },
                  { label: 'Total Web Series', val: seriesList.length },
                  { label: 'Total Users', val: usersList.length },
                  { label: 'Total Views', val: totalViews.toLocaleString() },
                  { label: 'Total Downloads', val: totalDownloads.toLocaleString() },
                  {
                    label: 'Storage Usage',
                    val: storageInfo
                      ? `${(storageInfo.totalBytes / (1024 * 1024)).toFixed(2)} MB`
                      : '0.00 MB',
                  },
                  { label: 'Active Ads', val: ads.filter((a) => a.active).length },
                  { label: 'Ad Impressions / Clicks', val: `${totalImpressions} / ${totalClicks}` },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="bg-[#151515] border border-white/10 rounded-lg p-4 space-y-1"
                  >
                    <p className="text-xs text-[#A8A8A8]">{kpi.label}</p>
                    <p className="text-xl font-display font-bold text-white tabular-nums">
                      {kpi.val}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'upload' && (
            <ChunkedUploadEngine
              user={user}
              categories={categories}
              genres={genres}
              languages={languages}
              existingMovies={movies}
              onSaved={() => {
                setSection('movies');
                loadAnalyticsAndStorage();
              }}
            />
          )}

          {section === 'movies' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-xl font-display font-bold text-white">Manage Movies</h2>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#A8A8A8] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={movieSearch}
                      onChange={(e) => setMovieSearch(e.target.value)}
                      placeholder="Filter movies..."
                      className="pl-8 pr-3 py-1.5 bg-[#151515] border border-white/10 rounded text-xs text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('upload')}
                    className="px-3 py-1.5 bg-[#E50914] text-white text-xs font-semibold rounded"
                  >
                    + Upload Movie
                  </button>
                </div>
              </div>

              <div className="bg-[#151515] border border-white/10 rounded-lg overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 text-[#A8A8A8]">
                    <tr>
                      <th className="py-3 px-4">Title</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Year</th>
                      <th className="py-3 px-4">License</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {movies
                      .filter((m) =>
                        m.title.toLowerCase().includes(movieSearch.toLowerCase())
                      )
                      .map((m) => (
                        <tr key={m.id} className="hover:bg-[#1C1C1C]">
                          <td className="py-3 px-4 font-medium text-white">{m.title}</td>
                          <td className="py-3 px-4 text-[#A8A8A8]">{m.category}</td>
                          <td className="py-3 px-4 tabular-nums text-[#A8A8A8]">
                            {m.releaseYear}
                          </td>
                          <td className="py-3 px-4 text-[#A8A8A8]">{m.licenseStatus}</td>
                          <td className="py-3 px-4">
                            <select
                              value={m.publicationStatus}
                              onChange={(e) =>
                                handleMovieStatusChange(
                                  m,
                                  e.target.value as PublicationStatus
                                )
                              }
                              className="bg-[#080808] border border-white/10 rounded px-2 py-1 text-white"
                            >
                              <option value="draft">draft</option>
                              <option value="scheduled">scheduled</option>
                              <option value="published">published</option>
                              <option value="unpublished">unpublished</option>
                              <option value="archived">archived</option>
                            </select>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => deleteMovieAdmin(user.uid, user.email, m.id)}
                              className="text-red-400 hover:text-red-300 p-1"
                              aria-label={`Delete ${m.title}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'series' && (
            <div className="space-y-6">
              <h2 className="text-xl font-display font-bold text-white">Manage Web Series</h2>
              <form
                onSubmit={handleCreateSeries}
                className="bg-[#151515] border border-white/10 rounded-lg p-5 space-y-4"
              >
                <h3 className="text-sm font-semibold text-white">Create New Series</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="text"
                    required
                    value={newSeriesTitle}
                    onChange={(e) => setNewSeriesTitle(e.target.value)}
                    placeholder="Series Title"
                    className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                  <input
                    type="text"
                    required
                    value={newSeriesOwner}
                    onChange={(e) => setNewSeriesOwner(e.target.value)}
                    placeholder="Copyright Owner"
                    className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  value={newSeriesDesc}
                  onChange={(e) => setNewSeriesDesc(e.target.value)}
                  placeholder="Series description..."
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#E50914] text-white text-xs font-semibold rounded"
                >
                  Save Web Series
                </button>
              </form>

              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {seriesList.map((s) => (
                  <div key={s.id} className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-white">{s.title}</p>
                      <p className="text-xs text-[#A8A8A8]">
                        {s.releaseYear} · {s.seasonsCount} Season(s) · {s.publicationStatus}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSeriesId(s.id);
                        setSection('episodes');
                      }}
                      className="px-3 py-1.5 bg-[#1C1C1C] border border-white/10 text-xs text-white rounded"
                    >
                      Manage Episodes
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'episodes' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-xl font-display font-bold text-white">Manage Episodes</h2>
                <select
                  value={selectedSeriesId}
                  onChange={(e) => setSelectedSeriesId(e.target.value)}
                  className="px-3 py-2 bg-[#151515] border border-white/10 rounded text-sm text-white"
                >
                  {seriesList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>

              <form
                onSubmit={handleCreateEpisode}
                className="bg-[#151515] border border-white/10 rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 gap-4"
              >
                <input
                  type="text"
                  required
                  value={epTitle}
                  onChange={(e) => setEpTitle(e.target.value)}
                  placeholder="Episode Title"
                  className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                />
                <input
                  type="url"
                  required
                  value={epHls}
                  onChange={(e) => setEpHls(e.target.value)}
                  placeholder="HLS (.m3u8) or MP4 URL"
                  className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                />
                <div className="flex gap-3">
                  <input
                    type="number"
                    min={1}
                    value={epSeason}
                    onChange={(e) => setEpSeason(Number(e.target.value))}
                    placeholder="Season"
                    className="w-1/3 px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={epNumber}
                    onChange={(e) => setEpNumber(Number(e.target.value))}
                    placeholder="Episode"
                    className="w-1/3 px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={epDuration}
                    onChange={(e) => setEpDuration(Number(e.target.value))}
                    placeholder="Min"
                    className="w-1/3 px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#E50914] text-white text-xs font-semibold rounded"
                >
                  Publish Episode
                </button>
              </form>

              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {episodesList.map((ep) => (
                  <div key={ep.id} className="p-4 flex items-center justify-between text-xs">
                    <span className="text-white font-medium">
                      S{ep.seasonNumber}E{ep.episodeNumber} · {ep.title} ({ep.durationMinutes} min)
                    </span>
                    <span className="text-[#A8A8A8]">{ep.publicationStatus}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(section === 'categories' || section === 'genres' || section === 'languages') && (
            <div className="space-y-4">
              <h2 className="text-xl font-display font-bold text-white capitalize">
                Manage {section}
              </h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!taxName.trim()) return;
                  const list =
                    section === 'categories'
                      ? categories
                      : section === 'genres'
                      ? genres
                      : languages;
                  await saveTaxonomyAdmin(section, {
                    id: `${section}_${taxName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
                    name: taxName.trim(),
                    slug: taxName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                    sortOrder: list.length + 1,
                    active: true,
                  });
                  setTaxName('');
                  setFeedback(`Added to ${section}.`);
                }}
                className="flex gap-3"
              >
                <input
                  type="text"
                  value={taxName}
                  onChange={(e) => setTaxName(e.target.value)}
                  placeholder={`New ${section.slice(0, -1)} name...`}
                  className="flex-1 px-3 py-2 bg-[#151515] border border-white/10 rounded text-sm text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#E50914] text-white text-xs font-semibold rounded"
                >
                  Add
                </button>
              </form>

              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {(section === 'categories'
                  ? categories
                  : section === 'genres'
                  ? genres
                  : languages
                ).map((item) => (
                  <div key={item.id} className="p-3.5 flex items-center justify-between text-sm">
                    <span className="text-white">{item.name}</span>
                    <button
                      type="button"
                      onClick={() => deleteTaxonomyAdmin(section, item.id)}
                      className="text-red-400 hover:text-red-300"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'ads' && (
            <div className="space-y-6">
              <h2 className="text-xl font-display font-bold text-white">
                Advertisement Management
              </h2>
              <form
                onSubmit={handleCreateAd}
                className="bg-[#151515] border border-white/10 rounded-lg p-5 space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <input
                    type="text"
                    required
                    value={adTitle}
                    onChange={(e) => setAdTitle(e.target.value)}
                    placeholder="Campaign Title"
                    className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                  <input
                    type="text"
                    required
                    value={adAdvertiser}
                    onChange={(e) => setAdAdvertiser(e.target.value)}
                    placeholder="Advertiser Name"
                    className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                  <select
                    value={adPlacement}
                    onChange={(e) => setAdPlacement(e.target.value as AdPlacement)}
                    className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  >
                    {AD_PLACEMENTS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <select
                    value={adFormat}
                    onChange={(e) => setAdFormat(e.target.value as AdFormat)}
                    className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  >
                    <option value="direct">Direct Campaign</option>
                    <option value="image_banner">Image Banner</option>
                    <option value="html5_creative">HTML5 Creative</option>
                    <option value="ad_tag">Third-Party Ad Tag</option>
                    <option value="adsense">Google AdSense</option>
                    <option value="ad_manager">Google Ad Manager</option>
                  </select>
                  <select
                    value={adDevice}
                    onChange={(e) => setAdDevice(e.target.value as 'all' | 'desktop' | 'mobile')}
                    className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  >
                    <option value="all">Desktop & Mobile</option>
                    <option value="desktop">Desktop Only</option>
                    <option value="mobile">Mobile Only</option>
                  </select>
                  <input
                    type="text"
                    value={adDimensions}
                    onChange={(e) => setAdDimensions(e.target.value)}
                    placeholder="Dimensions (e.g. 728x90)"
                    className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                  <input
                    type="url"
                    value={adDestUrl}
                    onChange={(e) => setAdDestUrl(e.target.value)}
                    placeholder="Destination URL"
                    className="px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                </div>

                {adFormat === 'image_banner' && (
                  <input
                    type="url"
                    value={adImageUrl}
                    onChange={(e) => setAdImageUrl(e.target.value)}
                    placeholder="Banner Image URL"
                    className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                )}

                {['html5_creative', 'ad_tag', 'adsense', 'ad_manager'].includes(adFormat) && (
                  <textarea
                    rows={3}
                    value={adHtmlContent}
                    onChange={(e) => setAdHtmlContent(e.target.value)}
                    placeholder="Paste approved ad tag / HTML5 snippet (renders in sandboxed iframe)..."
                    className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-xs font-mono text-white"
                  />
                )}

                <button
                  type="submit"
                  className="px-5 py-2 bg-[#E50914] text-white text-xs font-semibold rounded"
                >
                  Save Advertisement
                </button>
              </form>

              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {ads.map((ad) => (
                  <div key={ad.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="text-sm font-semibold text-white">{ad.title}</p>
                      <p className="text-[#A8A8A8]">
                        {ad.advertiserName} · {ad.placement} · {ad.format} · {ad.deviceTarget}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          saveAdvertisementAdmin(user.uid, user.email, {
                            ...ad,
                            active: !ad.active,
                          })
                        }
                        className={`px-3 py-1 rounded font-medium ${
                          ad.active
                            ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/30'
                            : 'bg-[#1C1C1C] text-[#A8A8A8]'
                        }`}
                      >
                        {ad.active ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteAdvertisementAdmin(user.uid, user.email, ad.id)}
                        className="text-red-400 hover:text-red-300"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'ad_analytics' && (
            <div className="space-y-6">
              <h2 className="text-xl font-display font-bold text-white">Ad Analytics & CTR</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-[#151515] border border-white/10 rounded-lg p-4">
                  <p className="text-xs text-[#A8A8A8]">Total Impressions</p>
                  <p className="text-2xl font-bold tabular-nums text-white">{totalImpressions}</p>
                </div>
                <div className="bg-[#151515] border border-white/10 rounded-lg p-4">
                  <p className="text-xs text-[#A8A8A8]">Total Clicks</p>
                  <p className="text-2xl font-bold tabular-nums text-white">{totalClicks}</p>
                </div>
                <div className="bg-[#151515] border border-white/10 rounded-lg p-4">
                  <p className="text-xs text-[#A8A8A8]">Overall CTR</p>
                  <p className="text-2xl font-bold tabular-nums text-white">{overallCtr}%</p>
                </div>
              </div>
              <p className="text-xs text-[#A8A8A8]">
                Note: Verified AdSense / Ad Manager revenue is reported inside your connected ad-network console; local figures above track real Firestore impressions and clicks.
              </p>
            </div>
          )}

          {section === 'users' && (
            <div className="space-y-4">
              <h2 className="text-xl font-display font-bold text-white">User Management</h2>
              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {usersList.map((u) => (
                  <div key={u.uid} className="p-4 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="text-sm font-semibold text-white">{u.displayName}</p>
                      <p className="text-[#A8A8A8] font-mono">{u.uid}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={u.role}
                        onChange={(e) =>
                          updateUserRoleOrStatusAdmin(
                            user.uid,
                            user.email,
                            u.uid,
                            e.target.value as 'user' | 'admin',
                            u.status
                          )
                        }
                        className="bg-[#1C1C1C] border border-white/10 rounded px-2 py-1 text-white"
                      >
                        <option value="user">user</option>
                        <option value="admin">admin</option>
                      </select>
                      <select
                        value={u.status}
                        onChange={(e) =>
                          updateUserRoleOrStatusAdmin(
                            user.uid,
                            user.email,
                            u.uid,
                            u.role,
                            e.target.value as 'active' | 'suspended'
                          )
                        }
                        className="bg-[#1C1C1C] border border-white/10 rounded px-2 py-1 text-white"
                      >
                        <option value="active">active</option>
                        <option value="suspended">suspended</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'copyright' && (
            <div className="space-y-6">
              <h2 className="text-xl font-display font-bold text-white">
                Copyright & DMCA Takedown Queue
              </h2>
              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {takedowns.length === 0 ? (
                  <p className="p-6 text-sm text-[#A8A8A8]">No copyright complaints or contact requests pending.</p>
                ) : (
                  takedowns.map((t) => (
                    <div key={t.id} className="p-4 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">
                          [{t.requestType.toUpperCase()}] {t.targetTitle || t.claimantName}
                        </span>
                        <span className="text-[#A8A8A8]">{t.status}</span>
                      </div>
                      <p className="text-[#A8A8A8]">
                        From: {t.claimantName} ({t.claimantEmail})
                      </p>
                      <p className="text-white/90">{t.details}</p>
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await updateTakedownStatusAdmin(
                              user.uid,
                              user.email,
                              t.id,
                              'resolved',
                              t.targetMediaId
                            );
                            loadAnalyticsAndStorage();
                          }}
                          className="px-3 py-1 bg-[#E50914] text-white rounded"
                        >
                          Resolve & Disable Disputed Content
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateTakedownStatusAdmin(user.uid, user.email, t.id, 'rejected');
                            loadAnalyticsAndStorage();
                          }}
                          className="px-3 py-1 bg-[#1C1C1C] text-white border border-white/10 rounded"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {section === 'reports' && (
            <div className="space-y-4">
              <h2 className="text-xl font-display font-bold text-white">Platform Reports</h2>
              <div className="bg-[#151515] border border-white/10 rounded-lg p-5 space-y-3 text-xs">
                <p className="text-sm font-semibold text-white">Most Viewed Movies</p>
                {[...movies]
                  .sort((a, b) => b.viewCount - a.viewCount)
                  .slice(0, 5)
                  .map((m) => (
                    <div key={m.id} className="flex justify-between py-1.5 border-b border-white/5">
                      <span className="text-white">{m.title}</span>
                      <span className="font-mono tabular-nums text-[#A8A8A8]">
                        {m.viewCount.toLocaleString()} views · {m.downloadCount.toLocaleString()} downloads
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {(section === 'seo' || section === 'settings') && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saveSiteSettingsAdmin(user.uid, user.email, settingsForm);
                onSiteSettingsChanged();
                setFeedback('Site and SEO settings updated.');
              }}
              className="bg-[#151515] border border-white/10 rounded-lg p-6 space-y-4"
            >
              <h2 className="text-xl font-display font-bold text-white">
                {section === 'seo' ? 'SEO & Indexing Settings' : 'Website Settings'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#A8A8A8] mb-1">Site Name</label>
                  <input
                    type="text"
                    value={settingsForm.siteName}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, siteName: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A8A8A8] mb-1">Tagline</label>
                  <input
                    type="text"
                    value={settingsForm.tagline}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, tagline: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#A8A8A8] mb-1">SEO Meta Title</label>
                <input
                  type="text"
                  value={settingsForm.seoTitle}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, seoTitle: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A8A8A8] mb-1">SEO Meta Description</label>
                <textarea
                  rows={2}
                  value={settingsForm.seoDescription}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, seoDescription: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
                />
              </div>
              <div className="flex flex-wrap gap-6 text-xs text-white">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={settingsForm.adsEnabled}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, adsEnabled: e.target.checked })
                    }
                    className="accent-[#E50914]"
                  />
                  Enable Advertisements Globally
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={settingsForm.maintenanceMode}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        maintenanceMode: e.target.checked,
                      })
                    }
                    className="accent-[#E50914]"
                  />
                  Maintenance Mode
                </label>
              </div>
              <button
                type="submit"
                className="px-5 py-2 bg-[#E50914] text-white text-xs font-semibold rounded"
              >
                Save Settings
              </button>
            </form>
          )}

          {section === 'storage' && (
            <div className="space-y-4">
              <h2 className="text-xl font-display font-bold text-white">
                Cloud & Vault Storage Management
              </h2>
              <div className="bg-[#151515] border border-white/10 rounded-lg p-5 text-xs space-y-2">
                <p className="text-white font-semibold">
                  Active Storage Provider: {storageInfo?.provider || 'local_vault'}
                </p>
                <p className="text-[#A8A8A8]">
                  Objects: {storageInfo?.objectCount ?? 0} · Used:{' '}
                  {storageInfo
                    ? `${(storageInfo.totalBytes / (1024 * 1024)).toFixed(2)} MB`
                    : '0.00 MB'}
                </p>
                <p className="text-[#A8A8A8]">
                  Configure R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET in environment secrets for Cloudflare R2 production delivery.
                </p>
              </div>
              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {(storageInfo?.objects || []).map((obj) => (
                  <div key={obj.key} className="p-3.5 flex items-center justify-between text-xs">
                    <span className="font-mono text-white truncate max-w-md">{obj.key}</span>
                    <div className="flex items-center gap-4">
                      <span className="tabular-nums text-[#A8A8A8]">
                        {(obj.size / (1024 * 1024)).toFixed(2)} MB
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteVaultObject(obj.key)}
                        className="text-red-400 hover:text-red-300"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {uploadJobs.length > 0 && (
                <div className="bg-[#151515] border border-white/10 rounded-lg p-4 space-y-2 text-xs">
                  <p className="font-semibold text-white">Recent Upload Jobs</p>
                  {uploadJobs.map((j) => (
                    <div key={j.id} className="flex justify-between text-[#A8A8A8]">
                      <span>{j.fileName}</span>
                      <span>
                        {j.status} ({j.progressPercent}%)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === 'security_logs' && (
            <div className="space-y-4">
              <h2 className="text-xl font-display font-bold text-white">
                Security & Audit Logs
              </h2>
              <div className="bg-[#151515] border border-white/10 rounded-lg divide-y divide-white/5">
                {auditLogs.length === 0 ? (
                  <p className="p-6 text-sm text-[#A8A8A8]">No audit entries recorded yet.</p>
                ) : (
                  auditLogs.map((log) => (
                    <div key={log.id} className="p-3.5 text-xs space-y-1">
                      <div className="flex justify-between text-white font-semibold">
                        <span>{log.action}</span>
                        <span className="font-mono text-[#A8A8A8]">{log.resourceType}</span>
                      </div>
                      <p className="text-[#A8A8A8]">
                        Actor: {log.actorEmail || log.actorUid}{' '}
                        {log.details ? `· ${log.details}` : ''}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {section === 'profile' && (
            <div className="bg-[#151515] border border-white/10 rounded-lg p-6 space-y-4">
              <h2 className="text-xl font-display font-bold text-white">Admin Profile & 2FA</h2>
              <p className="text-sm text-[#A8A8A8]">
                Authenticated Administrator: <strong className="text-white">{user.email}</strong> (Verified Google Identity)
              </p>
              <label className="flex items-center gap-3 text-sm text-white">
                <input
                  type="checkbox"
                  checked={totpEnabled}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    setTotpEnabled(next);
                    await updateUserPrivatePreferences(user.uid, { totpEnabled: next });
                    setFeedback(`Admin 2FA preference ${next ? 'enabled' : 'disabled'}.`);
                  }}
                  className="accent-[#E50914] w-4 h-4"
                />
                Require hardware/TOTP two-factor verification on sensitive admin actions
              </label>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
