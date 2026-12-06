import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "./api";
import { AddToAlbumModal } from "./components/AddToAlbumModal";
import { AlbumDetailView } from "./components/AlbumDetailView";
import { AlbumsView } from "./components/AlbumsView";
import { BackToTopButton } from "./components/BackToTopButton";
import { FoldersView } from "./components/FoldersView";
import { Lightbox } from "./components/Lightbox";
import { NavRail } from "./components/NavRail";
import { OrganizeFolderModal } from "./components/OrganizeFolderModal";
import { PeopleView } from "./components/PeopleView";
import { PersonDetailView } from "./components/PersonDetailView";
import { TimelineView } from "./components/TimelineView";
import { ToastStack } from "./components/ToastStack";
import { ToolsView } from "./components/ToolsView";
import { TooltipLayer } from "./components/TooltipLayer";
import { TopSearchBar } from "./components/TopSearchBar";
import { TrashView } from "./components/TrashView";
import type {
  AlbumSummary,
  ClusterItem,
  FolderItem,
  LabelSummary,
  MediaFilter,
  NavTab,
  PhotoItem,
  Stats,
  SystemInfo,
  ThemeMode,
  ThemeSeed,
  TimelineZoom,
  ToastItem,
  ToastTone,
  TrashResponse,
} from "./types";

interface HistorySnapshot {
  activeTab: NavTab;
  selectedClusterId: number | null;
  selectedAlbumId: number | null;
  activeFolder: string;
  selectedLabels: string[];
  mediaFilter: MediaFilter;
  lbOpen: boolean;
  lbIndex: number;
  scrollY?: number;
}

function getViewKey(tab: NavTab, cid: number | null, aid: number | null): string {
  if (tab === "people" && cid !== null) return `person-${cid}`;
  if (tab === "albums" && aid !== null) return `album-${aid}`;
  return tab;
}

export function App() {
  const [themeSeed, setThemeSeed] = useState<ThemeSeed>(
    () => (localStorage.getItem("ft-seed") as ThemeSeed) || "sage"
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(
    () => (localStorage.getItem("ft-mode") as ThemeMode) || "dark"
  );
  const [timelineZoom, setTimelineZoom] = useState<TimelineZoom>(
    () => (localStorage.getItem("ft-zoom") as TimelineZoom) || "month"
  );

  const [activeTab, setActiveTab] = useState<NavTab>("photos");
  const [selectedClusterId, setSelectedClusterId] = useState<number | null>(null);
  const [selectedAlbumId, setSelectedAlbumId] = useState<number | null>(null);

  const [stats, setStats] = useState<Stats | null>(null);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [clusters, setClusters] = useState<ClusterItem[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [availableLabels, setAvailableLabels] = useState<LabelSummary[]>([]);
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [trashData, setTrashData] = useState<TrashResponse | null>(null);
  const [loadingMetadata, setLoadingMetadata] = useState(true);

  const [query, setQuery] = useState("");
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [activeFolder, setActiveFolder] = useState("");
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>("all");
  const [timelineItems, setTimelineItems] = useState<PhotoItem[]>([]);
  const [timelineTotal, setTimelineTotal] = useState(0);
  const [timelinePage, setTimelinePage] = useState(1);
  const [timelinePages, setTimelinePages] = useState(1);
  const [loadingTimeline, setLoadingTimeline] = useState(true);

  const [lbItems, setLbItems] = useState<PhotoItem[] | null>(null);
  const [lbIndex, setLbIndex] = useState(0);
  const lastItemsRef = useRef<PhotoItem[]>([]);

  // Modals & multi-select floating UI tracking
  const [modalAddAlbumIds, setModalAddAlbumIds] = useState<number[] | null>(null);
  const [modalOrganizeIds, setModalOrganizeIds] = useState<number[] | null>(null);
  const [floatingBarCount, setFloatingBarCount] = useState(0);
  const [lastUndoBatchId, setLastUndoBatchId] = useState<string | null>(null);

  const isFirstThemeRef = useRef(true);
  const themeTimerRef = useRef<number | null>(null);
  const scrollMapRef = useRef<Record<string, number>>({});
  const pendingScrollYRef = useRef<number | null>(null);
  const viewKeyRef = useRef<string>("photos");
  viewKeyRef.current = getViewKey(activeTab, selectedClusterId, selectedAlbumId);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(0);
  const toastTimersRef = useRef<Record<number, number>>({});

  const dismissToast = useCallback((id: number) => {
    const existingTimer = toastTimersRef.current[id];
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      delete toastTimersRef.current[id];
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const scheduleToastDismiss = useCallback(
    (id: number, durationMs: number) => {
      const existingTimer = toastTimersRef.current[id];
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }
      toastTimersRef.current[id] = window.setTimeout(() => {
        delete toastTimersRef.current[id];
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
    },
    []
  );

  const notify = useCallback(
    (message: string, tone: ToastTone = "info", durationMs = 2800): number => {
      const id = ++toastIdRef.current;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone, durationMs }]);
      if (tone !== "loading") {
        scheduleToastDismiss(id, durationMs);
      }
      return id;
    },
    [scheduleToastDismiss]
  );

  const updateToast = useCallback(
    (
      id: number,
      patch: { message?: string; detail?: string; progress?: number | null }
    ) => {
      setToasts((prev) =>
        prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
      );
    },
    []
  );

  const resolveToast = useCallback(
    (
      id: number,
      message: string,
      tone: Exclude<ToastTone, "loading"> = "success",
      durationMs = 2800
    ) => {
      setToasts((prev) => {
        const exists = prev.some((t) => t.id === id);
        if (!exists) {
          return [
            ...prev.slice(-3),
            { id, message, detail: undefined, progress: undefined, tone, durationMs },
          ];
        }
        return prev.map((t) =>
          t.id === id
            ? { ...t, message, detail: undefined, progress: undefined, tone, durationMs }
            : t
        );
      });
      scheduleToastDismiss(id, durationMs);
    },
    [scheduleToastDismiss]
  );

  useEffect(() => {
    api.system().then(setSystemInfo).catch(() => {});
  }, []);

  useEffect(() => {
    localStorage.setItem("ft-zoom", timelineZoom);
  }, [timelineZoom]);

  useEffect(() => {
    const docEl = document.documentElement;
    if (isFirstThemeRef.current) {
      isFirstThemeRef.current = false;
    } else {
      docEl.classList.add("theme-transitioning");
      if (themeTimerRef.current !== null) {
        window.clearTimeout(themeTimerRef.current);
      }
      themeTimerRef.current = window.setTimeout(() => {
        docEl.classList.remove("theme-transitioning");
        themeTimerRef.current = null;
      }, 360);
    }
    docEl.setAttribute("data-theme", themeSeed);
    docEl.setAttribute("data-mode", themeMode);
    localStorage.setItem("ft-seed", themeSeed);
    localStorage.setItem("ft-mode", themeMode);
  }, [themeSeed, themeMode]);

  // Seed initial browser history entry and handle mouse macro Back / Forward + scroll restoration
  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    const initial: HistorySnapshot = {
      activeTab: "photos",
      selectedClusterId: null,
      selectedAlbumId: null,
      activeFolder: "",
      selectedLabels: [],
      mediaFilter: "all",
      lbOpen: false,
      lbIndex: 0,
      scrollY: 0,
    };
    window.history.replaceState(initial, "");

    function onPopState(e: PopStateEvent) {
      const state = e.state as HistorySnapshot | null;
      if (!state) return;
      const nextTab = state.activeTab ?? "photos";
      const nextClusterId = state.selectedClusterId ?? null;
      const nextAlbumId = state.selectedAlbumId ?? null;
      const nextViewKey = getViewKey(nextTab, nextClusterId, nextAlbumId);

      if (nextViewKey !== viewKeyRef.current) {
        scrollMapRef.current[viewKeyRef.current] = window.scrollY;
        pendingScrollYRef.current =
          typeof state.scrollY === "number"
            ? state.scrollY
            : (scrollMapRef.current[nextViewKey] ?? 0);
      }

      const nextLabels = state.selectedLabels ?? [];
      const nextLabelsKey = nextLabels.join("\u0000");

      setFloatingBarCount(0);
      setActiveTab(nextTab);
      setSelectedClusterId(nextClusterId);
      setSelectedAlbumId(nextAlbumId);
      setActiveFolder(state.activeFolder ?? "");
      setSelectedLabels((prev) =>
        prev.join("\u0000") === nextLabelsKey ? prev : nextLabels
      );
      setMediaFilter(state.mediaFilter ?? "all");

      if (state.lbOpen && lastItemsRef.current.length > 0) {
        setLbItems(lastItemsRef.current);
        setLbIndex(state.lbIndex ?? 0);
      } else {
        setLbItems(null);
      }
    }

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  function pushHistory(patch: Partial<HistorySnapshot>) {
    const currentY = window.scrollY;
    scrollMapRef.current[viewKeyRef.current] = currentY;
    if (window.history.state) {
      window.history.replaceState(
        { ...window.history.state, scrollY: currentY },
        ""
      );
    }

    const next: HistorySnapshot = {
      activeTab,
      selectedClusterId,
      selectedAlbumId,
      activeFolder,
      selectedLabels,
      mediaFilter,
      lbOpen: Boolean(lbItems),
      lbIndex,
      ...patch,
      scrollY: 0,
    };

    const nextViewKey = getViewKey(
      next.activeTab,
      next.selectedClusterId,
      next.selectedAlbumId
    );
    if (nextViewKey !== viewKeyRef.current) {
      const openingSubView =
        (next.selectedClusterId !== null && next.selectedClusterId !== selectedClusterId) ||
        (next.selectedAlbumId !== null && next.selectedAlbumId !== selectedAlbumId);
      pendingScrollYRef.current = openingSubView ? 0 : (scrollMapRef.current[nextViewKey] ?? 0);
      next.scrollY = pendingScrollYRef.current;
    } else {
      next.scrollY = currentY;
    }

    window.history.pushState(next, "");
  }

  function restorePendingScroll() {
    if (pendingScrollYRef.current === null) return;
    const targetY = pendingScrollYRef.current;
    pendingScrollYRef.current = null;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.scrollTo({ top: targetY, behavior: "instant" as ScrollBehavior });
      });
    });
  }

  const refreshMetadata = useCallback(async () => {
    setLoadingMetadata(true);
    try {
      await Promise.allSettled([
        api.stats().then(setStats),
        api.clusters(showHidden).then(setClusters),
        api.folders().then(setFolders),
        api.labels().then(setAvailableLabels),
        api.albums().then(setAlbums),
        api.trash().then(setTrashData),
      ]);
    } finally {
      setLoadingMetadata(false);
    }
  }, [showHidden]);

  useEffect(() => {
    refreshMetadata();
  }, [refreshMetadata]);

  const labelsKey = selectedLabels.join("\u0000");
  const activeFilterKey = `${mediaFilter}|${activeFolder}|${labelsKey}|${query}`;
  const [renderedFilterKey, setRenderedFilterKey] = useState(activeFilterKey);
  const timelineSeqRef = useRef(0);
  const prevQueryRef = useRef(query);

  const pageLimit = 120;

  const loadTimeline = useCallback(
    async (pageNum: number, append: boolean) => {
      const seq = ++timelineSeqRef.current;
      const requestFilterKey = `${mediaFilter}|${activeFolder}|${labelsKey}|${query}`;
      setLoadingTimeline(true);
      try {
        const res = await api.timeline({
          page: pageNum,
          limit: pageLimit,
          mediaFilter,
          folder: activeFolder,
          q: query,
          labels: labelsKey ? labelsKey.split("\u0000") : [],
        });
        if (seq !== timelineSeqRef.current) return;
        setTimelineItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setTimelineTotal(res.total);
        setTimelinePage(res.page);
        setTimelinePages(res.pages);
        if (!append) {
          setRenderedFilterKey(requestFilterKey);
        }
      } finally {
        if (seq === timelineSeqRef.current) {
          setLoadingTimeline(false);
        }
      }
    },
    [mediaFilter, activeFolder, query, labelsKey]
  );

  // Silently preload extra items when zoomed out to Year without wiping/re-rendering current grid
  useEffect(() => {
    if (
      timelineZoom === "year" &&
      timelineItems.length < 180 &&
      timelinePage < timelinePages &&
      !loadingTimeline
    ) {
      loadTimeline(timelinePage + 1, true);
    }
  }, [timelineZoom, timelineItems.length, timelinePage, timelinePages, loadingTimeline, loadTimeline]);

  useEffect(() => {
    const isSearchChange = prevQueryRef.current !== query;
    prevQueryRef.current = query;
    if (!isSearchChange) {
      loadTimeline(1, false);
      return;
    }
    const timer = setTimeout(() => {
      loadTimeline(1, false);
    }, 160);
    return () => clearTimeout(timer);
  }, [loadTimeline, query]);

  function openLightbox(items: PhotoItem[], idx: number) {
    lastItemsRef.current = items;
    setLbItems(items);
    setLbIndex(idx);
    pushHistory({ lbOpen: true, lbIndex: idx });
  }

  function closeLightbox() {
    if (window.history.state?.lbOpen) {
      window.history.back();
    } else {
      setLbItems(null);
    }
  }

  function handleSelectTab(tab: NavTab) {
    setFloatingBarCount(0);
    const cid = tab === "people" ? selectedClusterId : null;
    const aid = tab === "albums" ? selectedAlbumId : null;
    setActiveTab(tab);
    if (tab !== "people") setSelectedClusterId(null);
    if (tab !== "albums") setSelectedAlbumId(null);
    pushHistory({
      activeTab: tab,
      selectedClusterId: cid,
      selectedAlbumId: aid,
      lbOpen: false,
    });
  }

  function handleToggleLabel(lbl: string) {
    const next = selectedLabels.includes(lbl)
      ? selectedLabels.filter((x) => x !== lbl)
      : [...selectedLabels, lbl];
    setSelectedLabels(next);
    setActiveTab("photos");
    setSelectedClusterId(null);
    setSelectedAlbumId(null);
    pushHistory({
      activeTab: "photos",
      selectedClusterId: null,
      selectedAlbumId: null,
      selectedLabels: next,
      lbOpen: false,
    });
  }

  function handleClearFilters() {
    setQuery("");
    setSelectedLabels([]);
    setActiveFolder("");
    setMediaFilter("all");
    pushHistory({ selectedLabels: [], activeFolder: "", mediaFilter: "all" });
  }

  async function handleMerge(sourceIds: number[], targetId: number, label?: string) {
    const tid = notify("Merging clusters & updating training anchors...", "loading");
    try {
      const res = await api.mergeClusters(sourceIds, targetId, label);
      resolveToast(tid, `Merged into 1 cluster (${res.face_count} faces)`, "success");
      await refreshMetadata();
      await loadTimeline(1, false);
    } catch (err) {
      resolveToast(tid, "Failed to merge clusters", "error");
      throw err;
    }
  }

  async function handleQuickLabel(clusterId: number, label: string) {
    const tid = notify("Saving name & training prototype...", "loading");
    try {
      const res = await api.setClusterLabel(clusterId, label, true);
      if (res.merged) {
        resolveToast(
          tid,
          `Merged into "${res.label}" (${res.face_count ?? ""} faces)`,
          "success"
        );
      } else {
        resolveToast(
          tid,
          res.label ? `Saved name: ${res.label}` : "Cleared name",
          "success"
        );
      }
      await refreshMetadata();
      await loadTimeline(1, false);
    } catch (err) {
      resolveToast(tid, "Failed to save name", "error");
      throw err;
    }
  }

  async function handleMergeByName() {
    const tid = notify("Merging duplicate names & syncing anchors...", "loading");
    try {
      const res = await api.mergeByName();
      if (res.merged_clusters > 0) {
        resolveToast(
          tid,
          `Merged ${res.merged_clusters} duplicate cluster(s) across ${res.merged_groups} name(s)`,
          "success"
        );
      } else {
        resolveToast(tid, "No duplicate names to merge", "info");
      }
      await refreshMetadata();
      await loadTimeline(1, false);
    } catch {
      resolveToast(tid, "Failed to merge same names", "error");
    }
  }

  async function handleToggleIgnoreMany(clusterIds: number[]) {
    if (clusterIds.length === 0) return;
    const tid = notify(
      `Updating visibility for ${clusterIds.length} cluster(s)...`,
      "loading"
    );
    try {
      let hiddenCount = 0;
      let restoredCount = 0;
      for (const cid of clusterIds) {
        const res = await api.toggleClusterIgnore(cid);
        if (res.ignored) hiddenCount += 1;
        else restoredCount += 1;
      }
      await refreshMetadata();
      const summary =
        hiddenCount > 0 && restoredCount === 0
          ? `Hidden ${hiddenCount} cluster(s)`
          : restoredCount > 0 && hiddenCount === 0
          ? `Restored ${restoredCount} cluster(s)`
          : `Updated visibility for ${clusterIds.length} cluster(s)`;
      resolveToast(tid, summary, "success");
    } catch (err) {
      resolveToast(tid, "Failed to update cluster visibility", "error");
      throw err;
    }
  }

  async function handleRecluster() {
    const tid = notify("Running prototype-guided clustering...", "loading");
    try {
      const res = await api.recluster();
      resolveToast(
        tid,
        `Clustering complete (${res.clusters} clusters, ${res.labeled_clusters} named)`,
        "success",
        3600
      );
      await refreshMetadata();
      await loadTimeline(1, false);
    } catch (err) {
      resolveToast(tid, "Re-clustering failed", "error");
      throw err;
    }
  }

  const handleToggleFavorite = useCallback(
    async (ids: number[], favorite: boolean) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      setTimelineItems((prev) =>
        prev.map((p) => (idSet.has(p.photo_id) ? { ...p, is_favorite: favorite } : p))
      );
      setLbItems((prev) =>
        prev
          ? prev.map((p) => (idSet.has(p.photo_id) ? { ...p, is_favorite: favorite } : p))
          : null
      );
      const tid =
        ids.length > 1
          ? notify(
              favorite
                ? `Adding ${ids.length} item(s) to Favorites...`
                : `Removing ${ids.length} item(s) from Favorites...`,
              "loading"
            )
          : null;
      try {
        await api.setFavorite(ids, favorite);
        const msg = favorite
          ? `Added ${ids.length} item(s) to Favorites`
          : `Removed ${ids.length} item(s) from Favorites`;
        if (tid !== null) {
          resolveToast(tid, msg, "success", 2000);
        } else {
          notify(msg, "success", 2000);
        }
        await refreshMetadata();
        if (mediaFilter === "favorites" && !favorite) {
          await loadTimeline(1, false);
        }
      } catch {
        if (tid !== null) {
          resolveToast(tid, "Failed to update Favorites", "error");
        } else {
          notify("Failed to update Favorites", "error");
        }
        await loadTimeline(1, false);
      }
    },
    [mediaFilter, notify, resolveToast, refreshMetadata, loadTimeline]
  );

  const handleMoveToTrash = useCallback(
    async (ids: number[]) => {
      if (ids.length === 0) return;
      const tid = notify(`Moving ${ids.length} item(s) to Trash...`, "loading");
      try {
        const res = await api.moveToTrash(ids);
        if (res.batch_id) setLastUndoBatchId(res.batch_id);
        // Remove trashed items from open Lightbox cleanly
        setLbItems((prev) => {
          if (!prev) return null;
          const idSet = new Set(ids);
          const remaining = prev.filter((p) => !idSet.has(p.photo_id));
          if (remaining.length === 0) return null;
          setLbIndex((cur) => Math.min(cur, remaining.length - 1));
          return remaining;
        });
        await Promise.all([refreshMetadata(), loadTimeline(1, false)]);
        resolveToast(
          tid,
          `Moved ${res.moved} item(s) to Trash (${
            res.staged_physical > 0 ? "staged safely" : "soft-hidden"
          }) · Press Ctrl+Z to undo`,
          "info",
          4200
        );
      } catch {
        resolveToast(tid, "Failed to move item(s) to Trash", "error");
      }
    },
    [notify, resolveToast, refreshMetadata, loadTimeline]
  );

  const handleUndoBatch = useCallback(
    async (batchId: string) => {
      const tid = notify("Undoing last file operation...", "loading");
      try {
        const res = await api.undoBatch(batchId);
        if (batchId === lastUndoBatchId) setLastUndoBatchId(null);
        resolveToast(tid, `Undid ${res.reverted_count} file operation(s)`, "success");
        await refreshMetadata();
        await loadTimeline(1, false);
      } catch {
        resolveToast(tid, "Could not undo operation", "error");
      }
    },
    [lastUndoBatchId, notify, resolveToast, refreshMetadata, loadTimeline]
  );

  // Global Ctrl+Z / Cmd+Z shortcut for the most recent undoable batch
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && lastUndoBatchId) {
        e.preventDefault();
        handleUndoBatch(lastUndoBatchId);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lastUndoBatchId, handleUndoBatch]);

  const existingNames = useMemo(() => {
    const set = new Set<string>();
    for (const c of clusters) {
      const clean = c.label?.trim();
      if (clean) set.add(clean);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [clusters]);

  const viewKey = getViewKey(activeTab, selectedClusterId, selectedAlbumId);

  return (
    <div
      className="min-h-screen flex transition-colors duration-200"
      style={{ backgroundColor: "var(--md-surface)", color: "var(--md-on-surface)" }}
    >
      <NavRail
        activeTab={activeTab}
        trashCount={stats?.trashed ?? trashData?.total ?? 0}
        onSelectTab={handleSelectTab}
      />

      <main className="flex-1 min-w-0 flex flex-col">
        <TopSearchBar
          query={query}
          searching={loadingTimeline && query.trim().length > 0}
          onChangeQuery={(q) => {
            setQuery(q);
            if (activeTab !== "photos") setActiveTab("photos");
          }}
          selectedLabels={selectedLabels}
          onToggleLabel={handleToggleLabel}
          onClearFilters={handleClearFilters}
          availableLabels={availableLabels}
          stats={stats}
        />

        <AnimatePresence mode="wait" onExitComplete={restorePendingScroll}>
          <motion.div
            key={viewKey}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            className="flex-1"
          >
            {activeTab === "photos" && (
              <TimelineView
                items={timelineItems}
                total={timelineTotal}
                page={timelinePage}
                pages={timelinePages}
                loading={loadingTimeline}
                filterKey={renderedFilterKey}
                isFilterPending={loadingTimeline && renderedFilterKey !== activeFilterKey}
                mediaFilter={mediaFilter}
                onChangeMediaFilter={(mf) => {
                  setMediaFilter(mf);
                  pushHistory({ mediaFilter: mf });
                }}
                zoom={timelineZoom}
                onChangeZoom={setTimelineZoom}
                activeFolder={activeFolder}
                onClearFolder={() => {
                  setActiveFolder("");
                  pushHistory({ activeFolder: "" });
                }}
                onLoadMore={() => loadTimeline(timelinePage + 1, true)}
                lightboxOpen={Boolean(lbItems || modalAddAlbumIds || modalOrganizeIds)}
                onOpenLightbox={openLightbox}
                onToggleFavorite={handleToggleFavorite}
                onRequestAddToAlbum={(ids) => setModalAddAlbumIds(ids)}
                onRequestOrganize={(ids) => setModalOrganizeIds(ids)}
                onRequestTrash={handleMoveToTrash}
                onSelectionCountChange={setFloatingBarCount}
              />
            )}

            {activeTab === "people" && selectedClusterId === null && (
              <PeopleView
                clusters={clusters}
                loading={loadingMetadata}
                showHidden={showHidden}
                onToggleShowHidden={setShowHidden}
                onOpenPerson={(cid) => {
                  setSelectedClusterId(cid);
                  pushHistory({ activeTab: "people", selectedClusterId: cid });
                }}
                onQuickLabel={handleQuickLabel}
                onMerge={handleMerge}
                onToggleIgnoreMany={handleToggleIgnoreMany}
                onMergeByName={handleMergeByName}
                onNotify={notify}
                onSelectionCountChange={setFloatingBarCount}
              />
            )}

            {activeTab === "people" && selectedClusterId !== null && (
              <PersonDetailView
                clusterId={selectedClusterId}
                existingNames={existingNames}
                lightboxOpen={Boolean(lbItems || modalAddAlbumIds || modalOrganizeIds)}
                onBack={() => {
                  setSelectedClusterId(null);
                  pushHistory({ activeTab: "people", selectedClusterId: null });
                }}
                onOpenPerson={(cid) => {
                  setSelectedClusterId(cid);
                  pushHistory({ activeTab: "people", selectedClusterId: cid });
                }}
                onOpenLightbox={openLightbox}
                onFilterTogether={(a, b) => {
                  setSelectedLabels([a, b]);
                  setSelectedClusterId(null);
                  setActiveTab("photos");
                  pushHistory({
                    activeTab: "photos",
                    selectedClusterId: null,
                    selectedLabels: [a, b],
                  });
                }}
                onToggleFavorite={handleToggleFavorite}
                onRequestAddToAlbum={(ids) => setModalAddAlbumIds(ids)}
                onRequestOrganize={(ids) => setModalOrganizeIds(ids)}
                onRequestTrash={handleMoveToTrash}
                onOpenAlbum={(aid) => {
                  setSelectedClusterId(null);
                  setSelectedAlbumId(aid);
                  setActiveTab("albums");
                  pushHistory({
                    activeTab: "albums",
                    selectedClusterId: null,
                    selectedAlbumId: aid,
                  });
                }}
                onSelectionCountChange={setFloatingBarCount}
                onNotify={notify}
                onResolveToast={resolveToast}
                onDataChanged={() => {
                  refreshMetadata();
                  loadTimeline(1, false);
                }}
              />
            )}

            {activeTab === "albums" && selectedAlbumId === null && (
              <div className="px-4 md:px-8 pb-28 md:pb-16">
                <AlbumsView
                  albums={albums}
                  labels={availableLabels}
                  loading={loadingMetadata}
                  modalOpen={Boolean(lbItems || modalAddAlbumIds || modalOrganizeIds)}
                  onOpenAlbum={(aid) => {
                    setSelectedAlbumId(aid);
                    pushHistory({ activeTab: "albums", selectedAlbumId: aid });
                  }}
                  onRefresh={refreshMetadata}
                  onNotify={notify}
                  onUpdateToast={updateToast}
                  onResolveToast={resolveToast}
                  onSelectionCountChange={setFloatingBarCount}
                />
              </div>
            )}

            {activeTab === "albums" && selectedAlbumId !== null && (
              <div className="px-4 md:px-8 pb-32 md:pb-20">
                <AlbumDetailView
                  albumId={selectedAlbumId}
                  lightboxOpen={Boolean(lbItems || modalAddAlbumIds || modalOrganizeIds)}
                  onBack={() => {
                    setSelectedAlbumId(null);
                    pushHistory({ activeTab: "albums", selectedAlbumId: null });
                  }}
                  onOpenPhoto={openLightbox}
                  onToggleFavorite={handleToggleFavorite}
                  onRequestAddToAlbum={(ids) => setModalAddAlbumIds(ids)}
                  onRequestOrganize={(ids) => setModalOrganizeIds(ids)}
                  onRequestTrash={handleMoveToTrash}
                  onAlbumDeleted={async () => {
                    setSelectedAlbumId(null);
                    await refreshMetadata();
                    pushHistory({ activeTab: "albums", selectedAlbumId: null });
                  }}
                  onRefreshAlbums={refreshMetadata}
                  onSelectionCountChange={setFloatingBarCount}
                  onNotify={notify}
                  onUpdateToast={updateToast}
                  onResolveToast={resolveToast}
                />
              </div>
            )}

            {activeTab === "folders" && (
              <FoldersView
                folders={folders}
                loading={loadingMetadata}
                onOpenFolder={(folderPath) => {
                  setActiveFolder(folderPath);
                  setActiveTab("photos");
                  pushHistory({ activeTab: "photos", activeFolder: folderPath });
                }}
              />
            )}

            {activeTab === "trash" && (
              <div className="px-4 md:px-8 pb-28 md:pb-16">
                {trashData ? (
                  <TrashView
                    trash={trashData}
                    lightboxOpen={Boolean(lbItems)}
                    onOpenPhoto={openLightbox}
                    onRefresh={async () => {
                      await Promise.all([refreshMetadata(), loadTimeline(1, false)]);
                    }}
                    onNotify={notify}
                    onResolveToast={resolveToast}
                  />
                ) : (
                  <div className="space-y-4">
                    <div className="h-24 rounded-3xl ft-skeleton" />
                    <div className="flex flex-wrap gap-2.5">
                      {Array.from({ length: 8 }).map((_, i) => (
                        <div key={i} className="w-40 h-40 rounded-xl ft-skeleton" />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === "tools" && (
              <ToolsView
                stats={stats}
                systemInfo={systemInfo}
                themeSeed={themeSeed}
                onChangeSeed={(seed) => {
                  setThemeSeed(seed);
                  notify(`Theme switched to ${seed}`, "info", 1800);
                }}
                themeMode={themeMode}
                onChangeMode={(mode) => {
                  setThemeMode(mode);
                  notify(`${mode === "dark" ? "Dark" : "Light"} mode enabled`, "info", 1800);
                }}
                onRecluster={handleRecluster}
                onUndoBatch={handleUndoBatch}
                onDataChanged={() => {
                  refreshMetadata();
                  loadTimeline(1, false);
                }}
                onNotify={notify}
                onResolveToast={resolveToast}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <BackToTopButton
        hidden={Boolean(lbItems || modalAddAlbumIds || modalOrganizeIds)}
        elevated={floatingBarCount > 0}
      />

      <AnimatePresence>
        {modalAddAlbumIds && (
          <AddToAlbumModal
            photoIds={modalAddAlbumIds}
            onClose={() => setModalAddAlbumIds(null)}
            onSuccess={refreshMetadata}
            onNotify={notify}
            onResolveToast={resolveToast}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {modalOrganizeIds && (
          <OrganizeFolderModal
            photoIds={modalOrganizeIds}
            onClose={() => setModalOrganizeIds(null)}
            onSuccess={(batchId) => {
              if (batchId) setLastUndoBatchId(batchId);
              refreshMetadata();
              loadTimeline(1, false);
            }}
            onOpenSettings={() => handleSelectTab("tools")}
            onNotify={notify}
            onResolveToast={resolveToast}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {lbItems && (
          <Lightbox
            items={lbItems}
            index={lbIndex}
            existingNames={existingNames}
            fileManagerLabel={systemInfo?.file_manager_label}
            fileManagerName={systemInfo?.file_manager_name}
            onClose={closeLightbox}
            onNavigate={setLbIndex}
            onNotify={notify}
            onResolveToast={resolveToast}
            onToggleFavorite={(photo) =>
              handleToggleFavorite([photo.photo_id], !photo.is_favorite)
            }
            onMoveToTrash={(photo) => handleMoveToTrash([photo.photo_id])}
            onDataChanged={() => {
              refreshMetadata();
              loadTimeline(1, false);
            }}
          />
        )}
      </AnimatePresence>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
      <TooltipLayer />
    </div>
  );
}
export default App;
