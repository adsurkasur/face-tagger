import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "./api";
import { FoldersView } from "./components/FoldersView";
import { Lightbox } from "./components/Lightbox";
import { NavRail } from "./components/NavRail";
import { PeopleView } from "./components/PeopleView";
import { PersonDetailView } from "./components/PersonDetailView";
import { TimelineView } from "./components/TimelineView";
import { ToastStack } from "./components/ToastStack";
import { ToolsView } from "./components/ToolsView";
import { TopSearchBar } from "./components/TopSearchBar";
import type {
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
  ToastItem,
  ToastTone,
} from "./types";

interface HistorySnapshot {
  activeTab: NavTab;
  selectedClusterId: number | null;
  activeFolder: string;
  selectedLabels: string[];
  mediaFilter: MediaFilter;
  lbOpen: boolean;
  lbIndex: number;
  scrollY?: number;
}

function getViewKey(tab: NavTab, cid: number | null): string {
  return tab === "people" && cid !== null ? `person-${cid}` : tab;
}

export function App() {
  const [themeSeed, setThemeSeed] = useState<ThemeSeed>(
    () => (localStorage.getItem("ft-seed") as ThemeSeed) || "sage"
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(
    () => (localStorage.getItem("ft-mode") as ThemeMode) || "dark"
  );

  const [activeTab, setActiveTab] = useState<NavTab>("photos");
  const [selectedClusterId, setSelectedClusterId] = useState<number | null>(null);

  const [stats, setStats] = useState<Stats | null>(null);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [clusters, setClusters] = useState<ClusterItem[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [availableLabels, setAvailableLabels] = useState<LabelSummary[]>([]);

  const [query, setQuery] = useState("");
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [activeFolder, setActiveFolder] = useState("");
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>("all");
  const [timelineItems, setTimelineItems] = useState<PhotoItem[]>([]);
  const [timelineTotal, setTimelineTotal] = useState(0);
  const [timelinePage, setTimelinePage] = useState(1);
  const [timelinePages, setTimelinePages] = useState(1);
  const [loadingTimeline, setLoadingTimeline] = useState(false);

  const [lbItems, setLbItems] = useState<PhotoItem[] | null>(null);
  const [lbIndex, setLbIndex] = useState(0);
  const lastItemsRef = useRef<PhotoItem[]>([]);

  const isFirstThemeRef = useRef(true);
  const themeTimerRef = useRef<number | null>(null);
  const scrollMapRef = useRef<Record<string, number>>({});
  const pendingScrollYRef = useRef<number | null>(null);
  const viewKeyRef = useRef<string>("photos");
  viewKeyRef.current = getViewKey(activeTab, selectedClusterId);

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
          return [...prev.slice(-3), { id, message, tone, durationMs }];
        }
        return prev.map((t) =>
          t.id === id ? { ...t, message, tone, durationMs } : t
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
      const nextViewKey = getViewKey(nextTab, nextClusterId);

      if (nextViewKey !== viewKeyRef.current) {
        scrollMapRef.current[viewKeyRef.current] = window.scrollY;
        pendingScrollYRef.current =
          typeof state.scrollY === "number"
            ? state.scrollY
            : (scrollMapRef.current[nextViewKey] ?? 0);
      }

      const nextLabels = state.selectedLabels ?? [];
      const nextLabelsKey = nextLabels.join("\u0000");

      setActiveTab(nextTab);
      setSelectedClusterId(nextClusterId);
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
      activeFolder,
      selectedLabels,
      mediaFilter,
      lbOpen: Boolean(lbItems),
      lbIndex,
      ...patch,
      scrollY: 0,
    };

    const nextViewKey = getViewKey(next.activeTab, next.selectedClusterId);
    if (nextViewKey !== viewKeyRef.current) {
      pendingScrollYRef.current =
        next.selectedClusterId !== null && next.selectedClusterId !== selectedClusterId
          ? 0
          : (scrollMapRef.current[nextViewKey] ?? 0);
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
    const [s, c, f, l] = await Promise.all([
      api.stats(),
      api.clusters(showHidden),
      api.folders(),
      api.labels(),
    ]);
    setStats(s);
    setClusters(c);
    setFolders(f);
    setAvailableLabels(l);
  }, [showHidden]);

  useEffect(() => {
    refreshMetadata();
  }, [refreshMetadata]);

  const labelsKey = selectedLabels.join("\u0000");
  const activeFilterKey = `${mediaFilter}|${activeFolder}|${labelsKey}|${query}`;
  const [renderedFilterKey, setRenderedFilterKey] = useState(activeFilterKey);
  const timelineSeqRef = useRef(0);
  const prevQueryRef = useRef(query);

  const loadTimeline = useCallback(
    async (pageNum: number, append: boolean) => {
      const seq = ++timelineSeqRef.current;
      const requestFilterKey = `${mediaFilter}|${activeFolder}|${labelsKey}|${query}`;
      setLoadingTimeline(true);
      try {
        const res = await api.timeline({
          page: pageNum,
          limit: 60,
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
    const cid = tab === "people" ? selectedClusterId : null;
    setActiveTab(tab);
    if (tab !== "people") setSelectedClusterId(null);
    pushHistory({ activeTab: tab, selectedClusterId: cid, lbOpen: false });
  }

  function handleToggleLabel(lbl: string) {
    const next = selectedLabels.includes(lbl)
      ? selectedLabels.filter((x) => x !== lbl)
      : [...selectedLabels, lbl];
    setSelectedLabels(next);
    setActiveTab("photos");
    setSelectedClusterId(null);
    pushHistory({ activeTab: "photos", selectedClusterId: null, selectedLabels: next, lbOpen: false });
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

  async function handleToggleIgnore(clusterId: number) {
    try {
      const res = await api.toggleClusterIgnore(clusterId);
      notify(res.ignored ? "Cluster hidden" : "Cluster restored", "info");
      await refreshMetadata();
    } catch (err) {
      notify("Failed to update cluster visibility", "error");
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

  const existingNames = useMemo(() => {
    const set = new Set<string>();
    for (const c of clusters) {
      const clean = c.label?.trim();
      if (clean) set.add(clean);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [clusters]);

  const viewKey =
    activeTab === "people" && selectedClusterId !== null
      ? `person-${selectedClusterId}`
      : activeTab;

  return (
    <div
      className="min-h-screen flex transition-colors duration-200"
      style={{ backgroundColor: "var(--md-surface)", color: "var(--md-on-surface)" }}
    >
      <NavRail activeTab={activeTab} onSelectTab={handleSelectTab} />

      <main className="flex-1 min-w-0 flex flex-col">
        <TopSearchBar
          query={query}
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
                activeFolder={activeFolder}
                onClearFolder={() => {
                  setActiveFolder("");
                  pushHistory({ activeFolder: "" });
                }}
                onLoadMore={() => loadTimeline(timelinePage + 1, true)}
                onOpenLightbox={openLightbox}
              />
            )}

            {activeTab === "people" && selectedClusterId === null && (
              <PeopleView
                clusters={clusters}
                showHidden={showHidden}
                onToggleShowHidden={setShowHidden}
                onOpenPerson={(cid) => {
                  setSelectedClusterId(cid);
                  pushHistory({ activeTab: "people", selectedClusterId: cid });
                }}
                onQuickLabel={handleQuickLabel}
                onMerge={handleMerge}
                onToggleIgnore={handleToggleIgnore}
                onMergeByName={handleMergeByName}
                onNotify={notify}
              />
            )}

            {activeTab === "people" && selectedClusterId !== null && (
              <PersonDetailView
                clusterId={selectedClusterId}
                existingNames={existingNames}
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
                onNotify={notify}
                onResolveToast={resolveToast}
                onDataChanged={() => {
                  refreshMetadata();
                  loadTimeline(1, false);
                }}
              />
            )}

            {activeTab === "folders" && (
              <FoldersView
                folders={folders}
                onOpenFolder={(folderPath) => {
                  setActiveFolder(folderPath);
                  setActiveTab("photos");
                  pushHistory({ activeTab: "photos", activeFolder: folderPath });
                }}
              />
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
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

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
            onDataChanged={() => {
              refreshMetadata();
              loadTimeline(1, false);
            }}
          />
        )}
      </AnimatePresence>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
export default App;
