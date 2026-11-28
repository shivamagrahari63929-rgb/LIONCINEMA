import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_GENRES,
  DEFAULT_LANGUAGES,
  DEFAULT_SITE_SETTINGS,
  DEMO_ADS,
  DEMO_EPISODES,
  DEMO_MOVIES,
  DEMO_SERIES,
} from '../data/demoCatalog';
import type {
  AdEvent,
  Advertisement,
  AuditLog,
  DownloadLog,
  Episode,
  Movie,
  Series,
  SiteSettings,
  TakedownRequest,
  TaxonomyItem,
  UploadJob,
  UserPrivateInfo,
  UserProfile,
  WatchHistoryItem,
  WatchlistItem,
} from '../types/lioncinema';

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export function slugify(text: string): string {
  const s = text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return s || `item-${Date.now()}`;
}

function clampStr(val: string | undefined, max: number): string {
  if (!val) return '';
  return val.slice(0, max);
}

// --- User Profile & Auth Sync ---

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email === BOOTSTRAPPED_ADMIN_EMAIL) return true;
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function syncUserProfileOnSignIn(user: User): Promise<void> {
  const uid = sanitizeId(user.uid);
  const userPath = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const existingSnap = await getDoc(userRef);
    const displayName = clampStr(user.displayName || user.email?.split('@')[0] || 'Viewer', 100);
    const photoURL = user.photoURL ? clampStr(user.photoURL, 500) : undefined;

    if (!existingSnap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName,
        ...(photoURL ? { photoURL } : {}),
        role: 'user',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        ...(photoURL ? { photoURL } : {}),
        updatedAt: serverTimestamp(),
      });
    }

    const privateRef = doc(db, 'users', uid, 'private', 'info');
    const privateSnap = await getDoc(privateRef);
    const email = clampStr(user.email || 'user@lioncinema.example', 254);

    if (!privateSnap.exists()) {
      await setDoc(privateRef, {
        uid,
        email,
        totpEnabled: false,
        consentAnalytics: true,
        consentAds: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privateRef, {
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function fetchUserPrivateInfo(uid: string): Promise<UserPrivateInfo | null> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/private/info`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid, 'private', 'info'));
    return snap.exists() ? (snap.data() as UserPrivateInfo) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateUserPrivatePreferences(
  uid: string,
  updates: Partial<Pick<UserPrivateInfo, 'totpEnabled' | 'consentAnalytics' | 'consentAds'>>
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/private/info`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'private', 'info'), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserAccountData(uid: string): Promise<void> {
  const safeUid = sanitizeId(uid);
  try {
    const wlSnap = await getDocs(
      query(collection(db, 'users', safeUid, 'watchlist'), where('userId', '==', safeUid))
    );
    for (const d of wlSnap.docs) {
      await deleteDoc(d.ref);
    }
    const whSnap = await getDocs(
      query(collection(db, 'users', safeUid, 'watchHistory'), where('userId', '==', safeUid))
    );
    for (const d of whSnap.docs) {
      await deleteDoc(d.ref);
    }
    await deleteDoc(doc(db, 'users', safeUid, 'private', 'info'));
    await deleteDoc(doc(db, 'users', safeUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${safeUid}`);
  }
}

// --- Public Catalog Subscriptions ---

export function subscribePublishedMovies(
  onData: (movies: Movie[]) => void
): Unsubscribe {
  const q = query(collection(db, 'movies'), where('publicationStatus', '==', 'published'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Movie, 'id'>) }));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'movies')
  );
}

export function subscribeAllMoviesAdmin(onData: (movies: Movie[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'movies'),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Movie, 'id'>) }));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'movies')
  );
}

export function subscribePublishedSeries(onData: (series: Series[]) => void): Unsubscribe {
  const q = query(collection(db, 'series'), where('publicationStatus', '==', 'published'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Series, 'id'>) }));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'series')
  );
}

export function subscribeAllSeriesAdmin(onData: (series: Series[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'series'),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Series, 'id'>) }));
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'series')
  );
}

export async function fetchSeriesEpisodes(
  seriesId: string,
  includeDrafts = false
): Promise<Episode[]> {
  const safeSeriesId = sanitizeId(seriesId);
  const path = `series/${safeSeriesId}/episodes`;
  try {
    const colRef = collection(db, 'series', safeSeriesId, 'episodes');
    const q = includeDrafts
      ? colRef
      : query(colRef, where('publicationStatus', '==', 'published'));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Episode, 'id'>) }))
      .sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeTaxonomy(
  collectionName: 'categories' | 'genres' | 'languages',
  includeInactive: boolean,
  onData: (items: TaxonomyItem[]) => void
): Unsubscribe {
  const colRef = collection(db, collectionName);
  const q = includeInactive ? colRef : query(colRef, where('active', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TaxonomyItem, 'id'>) }))
        .sort((a, b) => a.sortOrder - b.sortOrder);
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, collectionName)
  );
}

export function subscribeActiveAds(
  includeInactive: boolean,
  onData: (ads: Advertisement[]) => void
): Unsubscribe {
  const colRef = collection(db, 'ads');
  const q = includeInactive ? colRef : query(colRef, where('active', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Advertisement, 'id'>) }));
      onData(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'ads')
  );
}

export async function fetchSiteSettings(): Promise<SiteSettings> {
  try {
    const snap = await getDoc(doc(db, 'siteSettings', 'global'));
    if (snap.exists()) {
      return snap.data() as SiteSettings;
    }
    return { ...DEFAULT_SITE_SETTINGS };
  } catch {
    return { ...DEFAULT_SITE_SETTINGS };
  }
}

// --- User Watchlist & Watch History ---

export function subscribeWatchlist(
  userId: string,
  onData: (items: WatchlistItem[]) => void
): Unsubscribe {
  const safeUid = sanitizeId(userId);
  const q = query(collection(db, 'users', safeUid, 'watchlist'), where('userId', '==', safeUid));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WatchlistItem, 'id'>) })));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, `users/${safeUid}/watchlist`)
  );
}

export async function toggleWatchlistItem(params: {
  userId: string;
  mediaId: string;
  mediaType: 'movie' | 'series';
  isFavorite?: boolean;
  remove?: boolean;
}): Promise<void> {
  const safeUid = sanitizeId(params.userId);
  const safeMediaId = sanitizeId(params.mediaId);
  const docId = `${params.mediaType}_${safeMediaId}`;
  const path = `users/${safeUid}/watchlist/${docId}`;
  try {
    const ref = doc(db, 'users', safeUid, 'watchlist', docId);
    if (params.remove) {
      await deleteDoc(ref);
      return;
    }
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        isFavorite: params.isFavorite ?? !snap.data().isFavorite,
      });
    } else {
      await setDoc(ref, {
        userId: safeUid,
        mediaId: safeMediaId,
        mediaType: params.mediaType,
        isFavorite: Boolean(params.isFavorite),
        addedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeWatchHistory(
  userId: string,
  onData: (items: WatchHistoryItem[]) => void
): Unsubscribe {
  const safeUid = sanitizeId(userId);
  const q = query(collection(db, 'users', safeUid, 'watchHistory'), where('userId', '==', safeUid));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WatchHistoryItem, 'id'>) })));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, `users/${safeUid}/watchHistory`)
  );
}

export async function saveWatchProgress(params: {
  userId: string;
  mediaId: string;
  mediaType: 'movie' | 'series';
  episodeId?: string;
  progressSeconds: number;
  durationSeconds: number;
}): Promise<void> {
  const safeUid = sanitizeId(params.userId);
  const safeMediaId = sanitizeId(params.mediaId);
  const docId = params.episodeId ? `${safeMediaId}_${sanitizeId(params.episodeId)}` : safeMediaId;
  const path = `users/${safeUid}/watchHistory/${docId}`;
  const completed =
    params.durationSeconds > 0 && params.progressSeconds / params.durationSeconds >= 0.92;

  try {
    const ref = doc(db, 'users', safeUid, 'watchHistory', docId);
    const snap = await getDoc(ref);
    const payload = {
      userId: safeUid,
      mediaId: safeMediaId,
      mediaType: params.mediaType,
      ...(params.episodeId ? { episodeId: sanitizeId(params.episodeId) } : {}),
      progressSeconds: Math.max(0, Math.round(params.progressSeconds)),
      durationSeconds: Math.max(0, Math.round(params.durationSeconds)),
      completed,
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        ...(params.episodeId ? { episodeId: sanitizeId(params.episodeId) } : {}),
        progressSeconds: payload.progressSeconds,
        durationSeconds: payload.durationSeconds,
        completed,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Public Telemetry & Legal Submissions ---

export async function recordAdEvent(params: {
  adId: string;
  eventType: 'impression' | 'click';
  placement: string;
}): Promise<void> {
  const id = sanitizeId(`adev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const width = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const deviceType: 'desktop' | 'mobile' | 'tablet' =
    width < 640 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop';
  try {
    await setDoc(doc(db, 'adEvents', id), {
      adId: sanitizeId(params.adId),
      eventType: params.eventType,
      placement: clampStr(params.placement, 64),
      deviceType,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `adEvents/${id}`);
  }
}

export async function recordDownloadLog(params: {
  userId?: string;
  mediaId: string;
  quality: '480p' | '720p' | '1080p';
}): Promise<void> {
  const id = sanitizeId(`dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  try {
    await setDoc(doc(db, 'downloadLogs', id), {
      ...(params.userId ? { userId: sanitizeId(params.userId) } : {}),
      mediaId: sanitizeId(params.mediaId),
      quality: params.quality,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `downloadLogs/${id}`);
  }
}

export async function submitTakedownOrContactRequest(params: {
  requestType: 'dmca' | 'contact' | 'grievance';
  claimantName: string;
  claimantEmail: string;
  targetMediaId?: string;
  targetTitle?: string;
  details: string;
}): Promise<string> {
  const id = sanitizeId(`req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  try {
    await setDoc(doc(db, 'takedownRequests', id), {
      requestType: params.requestType,
      claimantName: clampStr(params.claimantName.trim(), 150),
      claimantEmail: clampStr(params.claimantEmail.trim(), 254),
      ...(params.targetMediaId ? { targetMediaId: sanitizeId(params.targetMediaId) } : {}),
      ...(params.targetTitle ? { targetTitle: clampStr(params.targetTitle.trim(), 200) } : {}),
      details: clampStr(params.details.trim(), 4000),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `takedownRequests/${id}`);
  }
}

// --- Admin CRUD & Audit Operations ---

export async function writeAuditLog(params: {
  actorUid: string;
  actorEmail?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string;
  details?: string;
}): Promise<void> {
  const id = sanitizeId(`audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      actorUid: sanitizeId(params.actorUid),
      ...(params.actorEmail ? { actorEmail: clampStr(params.actorEmail, 254) } : {}),
      action: clampStr(params.action, 120),
      resourceType: clampStr(params.resourceType, 80),
      ...(params.resourceId ? { resourceId: sanitizeId(params.resourceId) } : {}),
      ...(params.details ? { details: clampStr(params.details, 1000) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function saveMovieAdmin(
  adminUid: string,
  adminEmail: string | null,
  movie: Omit<Movie, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'> & { id?: string }
): Promise<string> {
  const id = sanitizeId(movie.id || `mov_${slugify(movie.title)}_${Date.now().toString(36)}`);
  const ref = doc(db, 'movies', id);
  const path = `movies/${id}`;
  try {
    const existing = await getDoc(ref);
    const payload = {
      slug: slugify(movie.slug || movie.title),
      title: clampStr(movie.title.trim(), 200),
      shortDescription: clampStr(movie.shortDescription.trim(), 400),
      fullDescription: clampStr(movie.fullDescription.trim(), 4000),
      ...(movie.posterUrl ? { posterUrl: clampStr(movie.posterUrl, 1000) } : {}),
      ...(movie.backdropUrl ? { backdropUrl: clampStr(movie.backdropUrl, 1000) } : {}),
      releaseYear: Number(movie.releaseYear),
      durationMinutes: Number(movie.durationMinutes),
      category: clampStr(movie.category, 80),
      genres: movie.genres.slice(0, 12).map((g) => clampStr(g, 60)),
      languages: movie.languages.slice(0, 12).map((l) => clampStr(l, 60)),
      ...(movie.director ? { director: clampStr(movie.director, 150) } : {}),
      ...(movie.cast && movie.cast.length > 0
        ? { cast: movie.cast.slice(0, 25).map((c) => clampStr(c, 100)) }
        : {}),
      ...(movie.trailerUrl ? { trailerUrl: clampStr(movie.trailerUrl, 1000) } : {}),
      ...(movie.imdbId ? { imdbId: clampStr(movie.imdbId, 32) } : {}),
      ...(movie.verifiedRating !== undefined && movie.verifiedRating !== null
        ? { verifiedRating: Number(movie.verifiedRating) }
        : {}),
      ...(movie.certification ? { certification: clampStr(movie.certification, 24) } : {}),
      ...(movie.videoSourceKey ? { videoSourceKey: clampStr(movie.videoSourceKey, 500) } : {}),
      ...(movie.hlsStreamUrl ? { hlsStreamUrl: clampStr(movie.hlsStreamUrl, 1000) } : {}),
      streamingAvailable: Boolean(movie.streamingAvailable),
      downloadAvailable: Boolean(movie.downloadAvailable),
      ...(movie.downloadRenditions && movie.downloadRenditions.length > 0
        ? { downloadRenditions: movie.downloadRenditions.slice(0, 6) }
        : {}),
      ...(movie.subtitles && movie.subtitles.length > 0
        ? { subtitles: movie.subtitles.slice(0, 15) }
        : {}),
      copyrightOwner: clampStr(movie.copyrightOwner.trim(), 200),
      licenseStatus: movie.licenseStatus,
      ...(movie.licenseStartDate ? { licenseStartDate: clampStr(movie.licenseStartDate, 32) } : {}),
      ...(movie.licenseExpirationDate
        ? { licenseExpirationDate: clampStr(movie.licenseExpirationDate, 32) }
        : {}),
      publicationStatus: movie.publicationStatus,
      featured: Boolean(movie.featured),
      trending: Boolean(movie.trending),
      ...(movie.isDemo !== undefined ? { isDemo: Boolean(movie.isDemo) } : {}),
      ...(movie.seoTitle ? { seoTitle: clampStr(movie.seoTitle, 160) } : {}),
      ...(movie.seoDescription ? { seoDescription: clampStr(movie.seoDescription, 320) } : {}),
      viewCount: Math.max(0, Math.round(Number(movie.viewCount || 0))),
      downloadCount: Math.max(0, Math.round(Number(movie.downloadCount || 0))),
    };

    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdBy: sanitizeId(adminUid),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog({
        actorUid: adminUid,
        actorEmail: adminEmail,
        action: 'CREATE_MOVIE',
        resourceType: 'movie',
        resourceId: id,
        details: `Created movie "${payload.title}" (${payload.publicationStatus})`,
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        createdBy: existing.data().createdBy,
        createdAt: existing.data().createdAt,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog({
        actorUid: adminUid,
        actorEmail: adminEmail,
        action: 'UPDATE_MOVIE',
        resourceType: 'movie',
        resourceId: id,
        details: `Updated movie "${payload.title}" (${payload.publicationStatus})`,
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteMovieAdmin(
  adminUid: string,
  adminEmail: string | null,
  movieId: string
): Promise<void> {
  const id = sanitizeId(movieId);
  try {
    await deleteDoc(doc(db, 'movies', id));
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: 'DELETE_MOVIE',
      resourceType: 'movie',
      resourceId: id,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `movies/${id}`);
  }
}

export async function saveSeriesAdmin(
  adminUid: string,
  adminEmail: string | null,
  series: Omit<Series, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'> & { id?: string }
): Promise<string> {
  const id = sanitizeId(series.id || `ser_${slugify(series.title)}_${Date.now().toString(36)}`);
  const ref = doc(db, 'series', id);
  try {
    const existing = await getDoc(ref);
    const payload = {
      slug: slugify(series.slug || series.title),
      title: clampStr(series.title.trim(), 200),
      description: clampStr(series.description.trim(), 4000),
      ...(series.posterUrl ? { posterUrl: clampStr(series.posterUrl, 1000) } : {}),
      ...(series.backdropUrl ? { backdropUrl: clampStr(series.backdropUrl, 1000) } : {}),
      releaseYear: Number(series.releaseYear),
      seasonsCount: Math.max(1, Number(series.seasonsCount || 1)),
      genres: series.genres.slice(0, 12).map((g) => clampStr(g, 60)),
      languages: series.languages.slice(0, 12).map((l) => clampStr(l, 60)),
      copyrightOwner: clampStr(series.copyrightOwner.trim(), 200),
      licenseStatus: series.licenseStatus,
      publicationStatus: series.publicationStatus,
      featured: Boolean(series.featured),
      ...(series.isDemo !== undefined ? { isDemo: Boolean(series.isDemo) } : {}),
      viewCount: Math.max(0, Math.round(Number(series.viewCount || 0))),
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdBy: sanitizeId(adminUid),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        createdBy: existing.data().createdBy,
        createdAt: existing.data().createdAt,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: existing.exists() ? 'UPDATE_SERIES' : 'CREATE_SERIES',
      resourceType: 'series',
      resourceId: id,
      details: `Saved series "${payload.title}"`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `series/${id}`);
  }
}

export async function saveEpisodeAdmin(
  adminUid: string,
  adminEmail: string | null,
  episode: Omit<Episode, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const seriesId = sanitizeId(episode.seriesId);
  const id = sanitizeId(
    episode.id || `ep_s${episode.seasonNumber}e${episode.episodeNumber}_${Date.now().toString(36)}`
  );
  const ref = doc(db, 'series', seriesId, 'episodes', id);
  try {
    const existing = await getDoc(ref);
    const payload = {
      seriesId,
      seasonNumber: Math.max(1, Number(episode.seasonNumber)),
      episodeNumber: Math.max(1, Number(episode.episodeNumber)),
      title: clampStr(episode.title.trim(), 200),
      ...(episode.description ? { description: clampStr(episode.description, 2000) } : {}),
      durationMinutes: Math.max(1, Number(episode.durationMinutes)),
      ...(episode.thumbnailUrl ? { thumbnailUrl: clampStr(episode.thumbnailUrl, 1000) } : {}),
      ...(episode.videoSourceKey ? { videoSourceKey: clampStr(episode.videoSourceKey, 500) } : {}),
      ...(episode.hlsStreamUrl ? { hlsStreamUrl: clampStr(episode.hlsStreamUrl, 1000) } : {}),
      ...(episode.subtitles && episode.subtitles.length > 0
        ? { subtitles: episode.subtitles.slice(0, 15) }
        : {}),
      publicationStatus: episode.publicationStatus,
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        createdAt: existing.data().createdAt,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: existing.exists() ? 'UPDATE_EPISODE' : 'CREATE_EPISODE',
      resourceType: 'episode',
      resourceId: id,
      details: `Saved S${payload.seasonNumber}E${payload.episodeNumber} "${payload.title}"`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `series/${seriesId}/episodes/${id}`);
  }
}

export async function saveTaxonomyAdmin(
  collectionName: 'categories' | 'genres' | 'languages',
  item: Omit<TaxonomyItem, 'createdAt'>
): Promise<void> {
  const id = sanitizeId(item.id || `${collectionName}_${slugify(item.name)}`);
  const ref = doc(db, collectionName, id);
  try {
    const existing = await getDoc(ref);
    const payload = {
      name: clampStr(item.name.trim(), 80),
      slug: slugify(item.slug || item.name),
      ...(item.description ? { description: clampStr(item.description, 300) } : {}),
      sortOrder: Math.round(Number(item.sortOrder || 0)),
      active: Boolean(item.active),
    };
    if (!existing.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${collectionName}/${id}`);
  }
}

export async function deleteTaxonomyAdmin(
  collectionName: 'categories' | 'genres' | 'languages',
  id: string
): Promise<void> {
  const safeId = sanitizeId(id);
  try {
    await deleteDoc(doc(db, collectionName, safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${collectionName}/${safeId}`);
  }
}

export async function saveAdvertisementAdmin(
  adminUid: string,
  adminEmail: string | null,
  ad: Omit<Advertisement, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'> & { id?: string }
): Promise<string> {
  const id = sanitizeId(ad.id || `ad_${slugify(ad.title)}_${Date.now().toString(36)}`);
  const ref = doc(db, 'ads', id);
  try {
    const existing = await getDoc(ref);
    const payload = {
      title: clampStr(ad.title.trim(), 160),
      advertiserName: clampStr(ad.advertiserName.trim(), 160),
      placement: ad.placement,
      format: ad.format,
      ...(ad.destinationUrl ? { destinationUrl: clampStr(ad.destinationUrl, 1000) } : {}),
      ...(ad.imageUrl ? { imageUrl: clampStr(ad.imageUrl, 1000) } : {}),
      ...(ad.htmlContent ? { htmlContent: clampStr(ad.htmlContent, 4000) } : {}),
      ...(ad.dimensions ? { dimensions: clampStr(ad.dimensions, 40) } : {}),
      deviceTarget: ad.deviceTarget,
      ...(ad.displayFrequency ? { displayFrequency: Math.max(1, Number(ad.displayFrequency)) } : {}),
      active: Boolean(ad.active),
      ...(ad.startDate ? { startDate: clampStr(ad.startDate, 32) } : {}),
      ...(ad.endDate ? { endDate: clampStr(ad.endDate, 32) } : {}),
      impressions: Math.max(0, Math.round(Number(ad.impressions || 0))),
      clicks: Math.max(0, Math.round(Number(ad.clicks || 0))),
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdBy: sanitizeId(adminUid),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        createdBy: existing.data().createdBy,
        createdAt: existing.data().createdAt,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: existing.exists() ? 'UPDATE_AD' : 'CREATE_AD',
      resourceType: 'advertisement',
      resourceId: id,
      details: `Ad "${payload.title}" on ${payload.placement}`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `ads/${id}`);
  }
}

export async function deleteAdvertisementAdmin(
  adminUid: string,
  adminEmail: string | null,
  adId: string
): Promise<void> {
  const safeId = sanitizeId(adId);
  try {
    await deleteDoc(doc(db, 'ads', safeId));
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: 'DELETE_AD',
      resourceType: 'advertisement',
      resourceId: safeId,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `ads/${safeId}`);
  }
}

export async function saveUploadJobAdmin(
  job: Omit<UploadJob, 'createdAt' | 'updatedAt'>
): Promise<void> {
  const safeId = sanitizeId(job.id);
  const ref = doc(db, 'uploadJobs', safeId);
  try {
    const existing = await getDoc(ref);
    const payload = {
      adminUid: sanitizeId(job.adminUid),
      fileName: clampStr(job.fileName, 255),
      fileSize: Math.max(0, Math.round(job.fileSize)),
      mimeType: clampStr(job.mimeType, 100),
      ...(job.sha256 ? { sha256: clampStr(job.sha256, 128) } : {}),
      storageKey: clampStr(job.storageKey, 500),
      storageProvider: job.storageProvider,
      status: job.status,
      progressPercent: Math.min(100, Math.max(0, Number(job.progressPercent))),
      ...(job.movieId ? { movieId: sanitizeId(job.movieId) } : {}),
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        createdAt: existing.data().createdAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `uploadJobs/${safeId}`);
  }
}

export async function fetchAdminAnalyticsData(): Promise<{
  users: UserProfile[];
  adEvents: AdEvent[];
  downloadLogs: DownloadLog[];
  takedowns: TakedownRequest[];
  auditLogs: AuditLog[];
  uploadJobs: UploadJob[];
}> {
  try {
    const [usersSnap, adEventsSnap, downloadsSnap, takedownsSnap, auditsSnap, uploadsSnap] =
      await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'adEvents')),
        getDocs(collection(db, 'downloadLogs')),
        getDocs(collection(db, 'takedownRequests')),
        getDocs(collection(db, 'auditLogs')),
        getDocs(collection(db, 'uploadJobs')),
      ]);

    return {
      users: usersSnap.docs.map((d) => d.data() as UserProfile),
      adEvents: adEventsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdEvent, 'id'>) })),
      downloadLogs: downloadsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<DownloadLog, 'id'>),
      })),
      takedowns: takedownsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<TakedownRequest, 'id'>),
      })),
      auditLogs: auditsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) })),
      uploadJobs: uploadsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<UploadJob, 'id'>),
      })),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_analytics');
  }
}

export async function updateTakedownStatusAdmin(
  adminUid: string,
  adminEmail: string | null,
  requestId: string,
  status: TakedownRequest['status'],
  disableMovieId?: string
): Promise<void> {
  const safeId = sanitizeId(requestId);
  try {
    await updateDoc(doc(db, 'takedownRequests', safeId), {
      status,
      updatedAt: serverTimestamp(),
    });
    if (disableMovieId) {
      const mId = sanitizeId(disableMovieId);
      const mRef = doc(db, 'movies', mId);
      const mSnap = await getDoc(mRef);
      if (mSnap.exists()) {
        await updateDoc(mRef, {
          publicationStatus: 'unpublished',
          licenseStatus: 'disputed',
          updatedAt: serverTimestamp(),
        });
      }
    }
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: 'UPDATE_TAKEDOWN',
      resourceType: 'takedownRequest',
      resourceId: safeId,
      details: `Marked request ${status}${disableMovieId ? ` and disabled ${disableMovieId}` : ''}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `takedownRequests/${safeId}`);
  }
}

export async function updateUserRoleOrStatusAdmin(
  adminUid: string,
  adminEmail: string | null,
  targetUid: string,
  role: 'user' | 'admin',
  status: 'active' | 'suspended'
): Promise<void> {
  const safeUid = sanitizeId(targetUid);
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      role,
      status,
      updatedAt: serverTimestamp(),
    });
    if (role === 'admin') {
      await setDoc(doc(db, 'admins', safeUid), {
        uid: safeUid,
        email: `${safeUid}@lioncinema.user`,
        grantedBy: sanitizeId(adminUid),
        createdAt: serverTimestamp(),
      });
    } else if (safeUid !== adminUid) {
      await deleteDoc(doc(db, 'admins', safeUid)).catch(() => {});
    }
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: 'UPDATE_USER_ACCESS',
      resourceType: 'user',
      resourceId: safeUid,
      details: `Set role=${role}, status=${status}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${safeUid}`);
  }
}

export async function saveSiteSettingsAdmin(
  adminUid: string,
  adminEmail: string | null,
  settings: Omit<SiteSettings, 'updatedAt'>
): Promise<void> {
  try {
    await setDoc(doc(db, 'siteSettings', 'global'), {
      siteName: clampStr(settings.siteName, 80),
      tagline: clampStr(settings.tagline, 160),
      seoTitle: clampStr(settings.seoTitle, 160),
      seoDescription: clampStr(settings.seoDescription, 320),
      adsEnabled: Boolean(settings.adsEnabled),
      maintenanceMode: Boolean(settings.maintenanceMode),
      ...(settings.grievanceOfficerEmail
        ? { grievanceOfficerEmail: clampStr(settings.grievanceOfficerEmail, 254) }
        : {}),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: adminUid,
      actorEmail: adminEmail,
      action: 'UPDATE_SITE_SETTINGS',
      resourceType: 'siteSettings',
      resourceId: 'global',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'siteSettings/global');
  }
}

export async function seedDemoCatalogToFirestore(
  adminUid: string,
  adminEmail: string | null
): Promise<void> {
  for (const cat of DEFAULT_CATEGORIES) {
    await saveTaxonomyAdmin('categories', cat);
  }
  for (const gen of DEFAULT_GENRES) {
    await saveTaxonomyAdmin('genres', gen);
  }
  for (const lang of DEFAULT_LANGUAGES) {
    await saveTaxonomyAdmin('languages', lang);
  }
  for (const mov of DEMO_MOVIES) {
    await saveMovieAdmin(adminUid, adminEmail, { ...mov, isDemo: true });
  }
  for (const ser of DEMO_SERIES) {
    const serId = await saveSeriesAdmin(adminUid, adminEmail, { ...ser, isDemo: true });
    const eps = DEMO_EPISODES[ser.id] || [];
    for (const ep of eps) {
      await saveEpisodeAdmin(adminUid, adminEmail, { ...ep, seriesId: serId });
    }
  }
  for (const ad of DEMO_ADS) {
    await saveAdvertisementAdmin(adminUid, adminEmail, ad);
  }
  await saveSiteSettingsAdmin(adminUid, adminEmail, DEFAULT_SITE_SETTINGS);
  await writeAuditLog({
    actorUid: adminUid,
    actorEmail: adminEmail,
    action: 'SEED_DEMO_CATALOG',
    resourceType: 'system',
    details: 'Populated Firestore with clearly labeled demo catalog and taxonomy.',
  });
}
