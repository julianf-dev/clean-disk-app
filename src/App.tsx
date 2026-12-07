import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  AppWindow,
  ArrowLeft,
  Box,
  Code2,
  Cpu,
  Download,
  FileText,
  Film,
  Folder,
  HardDrive,
  Image as ImageIcon,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { WaffleMap } from './components/WaffleMap';
import {
  AppEntry,
  CategoryId,
  CategorySummary,
  CleanupItem,
  DiskInfo,
  FolderEntry,
  LargeFileEntry,
  ProjectCleanable,
  ScanProgress,
  ScanResult,
  SortMode,
  TabId,
  TrashProgress,
} from './types';
import { CATEGORY_COLORS, formatBytes, formatNumber, formatRelativeDate } from './utils';

const TABS: { id: TabId; label: string; key: string }[] = [
  { id: 'grandes', label: 'Grandes', key: '1' },
  { id: 'carpetas', label: 'Carpetas', key: '2' },
  { id: 'proyectos', label: 'Proyectos', key: '3' },
  { id: 'limpieza', label: 'Limpieza', key: '4' },
  { id: 'apps', label: 'Apps', key: '5' },
];

function CategoryIcon({ category, color }: { category: CategoryId; color: string }) {
  const props = { size: 15, style: { color } };
  switch (category) {
    case 'video_audio':
      return <Film {...props} />;
    case 'dev':
      return <Code2 {...props} />;
    case 'images':
      return <ImageIcon {...props} />;
    case 'apps':
      return <AppWindow {...props} />;
    case 'downloads':
      return <Download {...props} />;
    case 'ai_models':
      return <Cpu {...props} />;
    case 'documents':
      return <FileText {...props} />;
    default:
      return <Box {...props} />;
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('grandes');
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [liveProgress, setLiveProgress] = useState<ScanProgress | null>(null);
  const [drives, setDrives] = useState<DiskInfo[]>([]);
  const [rootPath, setRootPath] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [trashProgress, setTrashProgress] = useState<TrashProgress | null>(null);

  // Filters & sorting
  const [filterText, setFilterText] = useState('');
  const [showFilter, setShowFilter] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>('size');
  const [groupByCategory, setGroupByCategory] = useState(false);

  // Selection & cursor
  const [cursorIndex, setCursorIndex] = useState(0);
  const [markedPaths, setMarkedPaths] = useState<Set<string>>(new Set());
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Carpetas drill-down
  const [folderStack, setFolderStack] = useState<{ path: string; name: string }[]>([]);
  const [currentFolders, setCurrentFolders] = useState<FolderEntry[]>([]);
  const [loadingFolders, setLoadingFolders] = useState(false);

  // Limpieza & Apps (lazy-loaded)
  const [cleanupItems, setCleanupItems] = useState<CleanupItem[]>([]);
  const [loadingCleanup, setLoadingCleanup] = useState(false);
  const [cleanupLoaded, setCleanupLoaded] = useState(false);
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [appsLoaded, setAppsLoaded] = useState(false);

  const filterInputRef = useRef<HTMLInputElement>(null);

  const runScan = useCallback(async (targetPath?: string) => {
    setScanning(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setLiveProgress(null);
    setMarkedPaths(new Set());
    try {
      const result = await invoke<ScanResult>('start_scan', {
        rootPath: targetPath || null,
      });
      setScanResult(result);
      setRootPath(result.root_path);
      setCurrentFolders(result.root_folders);
      setFolderStack([{ path: result.root_path, name: 'Carpeta analizada' }]);
    } catch (err) {
      const msg = String(err);
      if (!msg.includes('cancelado')) {
        setErrorMsg(msg);
      }
    } finally {
      setScanning(false);
    }
  }, []);

  const loadCleanup = useCallback(async () => {
    setLoadingCleanup(true);
    try {
      const items = await invoke<CleanupItem[]>('get_cleanup_items');
      setCleanupItems(items);
      setCleanupLoaded(true);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setLoadingCleanup(false);
    }
  }, []);

  const loadApps = useCallback(async () => {
    setLoadingApps(true);
    try {
      const list = await invoke<AppEntry[]>('get_installed_apps');
      setApps(list);
      setAppsLoaded(true);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setLoadingApps(false);
    }
  }, []);

  useEffect(() => {
    let unlistenScan: (() => void) | undefined;
    let unlistenTrash: (() => void) | undefined;

    listen<ScanProgress>('scan-progress', (event) => {
      setLiveProgress(event.payload);
    }).then((fn) => {
      unlistenScan = fn;
    });

    listen<TrashProgress>('trash-progress', (event) => {
      setTrashProgress(event.payload);
    }).then((fn) => {
      unlistenTrash = fn;
    });

    invoke<DiskInfo[]>('get_drives').then(setDrives).catch(() => {});
    invoke<string>('get_default_root')
      .then((def) => {
        setRootPath(def);
        runScan(def);
      })
      .catch(() => runScan());

    return () => {
      if (unlistenScan) unlistenScan();
      if (unlistenTrash) unlistenTrash();
    };
  }, [runScan]);

  useEffect(() => {
    if (activeTab === 'limpieza' && !cleanupLoaded && !loadingCleanup) {
      loadCleanup();
    } else if (activeTab === 'apps' && !appsLoaded && !loadingApps) {
      loadApps();
    }
  }, [activeTab, cleanupLoaded, loadingCleanup, appsLoaded, loadingApps, loadCleanup, loadApps]);

  const openFolder = useCallback(async (folder: FolderEntry) => {
    setLoadingFolders(true);
    try {
      const children = await invoke<FolderEntry[]>('list_folder_children', {
        path: folder.path,
      });
      setFolderStack((prev) => [...prev, { path: folder.path, name: folder.name }]);
      setCurrentFolders(children);
      setCursorIndex(0);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setLoadingFolders(false);
    }
  }, []);

  const navigateFolderUp = useCallback(
    async (index?: number) => {
      if (folderStack.length <= 1) return;
      const targetIdx = index !== undefined ? index : folderStack.length - 2;
      const target = folderStack[targetIdx];
      setLoadingFolders(true);
      try {
        const children = await invoke<FolderEntry[]>('list_folder_children', {
          path: target.path,
        });
        setFolderStack((prev) => prev.slice(0, targetIdx + 1));
        setCurrentFolders(children);
        setCursorIndex(0);
      } catch (err) {
        setErrorMsg(String(err));
      } finally {
        setLoadingFolders(false);
      }
    },
    [folderStack]
  );

  const handleMoveMarkedToTrash = useCallback(async () => {
    const paths = Array.from(markedPaths);
    if (paths.length === 0 || deleting) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setDeleting(true);
    setTrashProgress({
      current: 0,
      total: paths.length,
      current_name: 'Preparando...',
      deleted_count: 0,
      skipped_count: 0,
      done: false,
    });
    try {
      const res = await invoke<{
        deleted_count: number;
        skipped_count: number;
        errors: string[];
      }>('move_to_trash', { paths });

      setMarkedPaths(new Set());
      if (res.deleted_count > 0) {
        setScanResult((prev) =>
          prev
            ? {
                ...prev,
                large_files: prev.large_files.filter((f) => !paths.includes(f.path)),
                projects: prev.projects.filter((p) => !paths.includes(p.path)),
              }
            : prev
        );
        setCurrentFolders((prev) => prev.filter((f) => !paths.includes(f.path)));
        setStatusMsg(
          res.skipped_count > 0
            ? `Se enviaron ${res.deleted_count} elementos a la papelera (${res.skipped_count} en uso omitidos).`
            : `Se enviaron ${res.deleted_count} elementos a la papelera.`
        );
        if (activeTab === 'limpieza') {
          loadCleanup();
        }
      } else if (res.errors.length > 0) {
        setErrorMsg(`No se pudo eliminar: ${res.errors[0]}`);
      } else {
        setStatusMsg('Los elementos seleccionados ya no existían en disco.');
      }
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setDeleting(false);
      setTrashProgress(null);
    }
  }, [markedPaths, deleting, activeTab, loadCleanup]);

  const filteredLargeFiles = useMemo(() => {
    const base = scanResult?.large_files ?? [];
    const q = filterText.trim().toLowerCase();
    const list = base.filter((f) => {
      if (selectedCategory && f.category !== selectedCategory) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.parent_dir.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
    const compareItem = (a: LargeFileEntry, b: LargeFileEntry) => {
      if (sortMode === 'name') {
        return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
      }
      if (sortMode === 'date') {
        return b.modified_secs - a.modified_secs || b.size - a.size;
      }
      return b.size - a.size;
    };

    const sorted = [...list];
    if (groupByCategory) {
      sorted.sort((a, b) => a.category.localeCompare(b.category) || compareItem(a, b));
    } else {
      sorted.sort(compareItem);
    }
    return sorted;
  }, [scanResult, filterText, selectedCategory, sortMode, groupByCategory]);

  const filteredFolders = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = currentFolders.filter((f) => !q || f.name.toLowerCase().includes(q));
    return [...list].sort((a, b) =>
      sortMode === 'name'
        ? a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })
        : sortMode === 'date'
        ? b.modified_secs - a.modified_secs || b.size - a.size
        : b.size - a.size
    );
  }, [currentFolders, filterText, sortMode]);

  const filteredProjects = useMemo(() => {
    const base = scanResult?.projects ?? [];
    const q = filterText.trim().toLowerCase();
    const list = base.filter(
      (p) =>
        !q ||
        p.project_name.toLowerCase().includes(q) ||
        p.kind.toLowerCase().includes(q) ||
        p.path.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) =>
      sortMode === 'name'
        ? a.project_name.localeCompare(b.project_name, 'es', { sensitivity: 'base' })
        : sortMode === 'date'
        ? b.modified_secs - a.modified_secs || b.size - a.size
        : b.size - a.size
    );
  }, [scanResult, filterText, sortMode]);

  const filteredCleanup = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = cleanupItems.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.path.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) =>
      sortMode === 'name'
        ? a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })
        : sortMode === 'date'
        ? b.file_count - a.file_count || b.size - a.size
        : b.size - a.size
    );
  }, [cleanupItems, filterText, sortMode]);

  const filteredApps = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = apps.filter(
      (a) =>
        !q ||
        a.name.toLowerCase().includes(q) ||
        a.publisher.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) =>
      sortMode === 'name'
        ? a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })
        : b.size - a.size || a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })
    );
  }, [apps, filterText, sortMode]);

  const activeListPaths: string[] = useMemo(() => {
    switch (activeTab) {
      case 'grandes':
        return filteredLargeFiles.map((f) => f.path);
      case 'carpetas':
        return filteredFolders.map((f) => f.path);
      case 'proyectos':
        return filteredProjects.map((p) => p.path);
      case 'limpieza':
        return filteredCleanup.map((c) => c.path);
      case 'apps':
        return filteredApps.map((a) => a.install_location || a.name);
    }
  }, [activeTab, filteredLargeFiles, filteredFolders, filteredProjects, filteredCleanup, filteredApps]);

  const toggleMark = useCallback((path: string) => {
    if (!path) return;
    setMarkedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const inInput = target.tagName === 'INPUT' || target.tagName === 'SELECT';

      if (e.key === 'Escape') {
        setShowShortcuts(false);
        setShowFilter(false);
        if (inInput) target.blur();
        return;
      }

      if (inInput) return;

      if (e.key >= '1' && e.key <= '5') {
        const idx = Number(e.key) - 1;
        setActiveTab(TABS[idx].id);
        setCursorIndex(0);
        return;
      }
      if (e.key === '?') {
        setShowShortcuts((v) => !v);
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        setShowFilter(true);
        setTimeout(() => filterInputRef.current?.focus(), 20);
        return;
      }
      if (e.key.toLowerCase() === 's') {
        setSortMode((m) => (m === 'size' ? 'name' : m === 'name' ? 'date' : 'size'));
        setCursorIndex(0);
        return;
      }
      if (e.key.toLowerCase() === 'c') {
        setGroupByCategory((g) => !g);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCursorIndex((i) => Math.min(i + 1, Math.max(0, activeListPaths.length - 1)));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCursorIndex((i) => Math.max(0, i - 1));
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        const path = activeListPaths[cursorIndex];
        if (path && activeTab !== 'apps') toggleMark(path);
        return;
      }
      if (e.key === 'Enter') {
        if (activeTab === 'carpetas') {
          const folder = filteredFolders[cursorIndex];
          if (folder) openFolder(folder);
        } else {
          const path = activeListPaths[cursorIndex];
          if (path) invoke('reveal_in_explorer', { path }).catch(() => {});
        }
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        if (markedPaths.size > 0) {
          e.preventDefault();
          handleMoveMarkedToTrash();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeListPaths,
    activeTab,
    cursorIndex,
    filteredFolders,
    handleMoveMarkedToTrash,
    markedPaths.size,
    openFolder,
    toggleMark,
  ]);

  const categories: CategorySummary[] =
    (scanning && liveProgress?.categories) || scanResult?.categories || [];
  const totalScannedBytes =
    (scanning ? liveProgress?.scanned_bytes : scanResult?.total_scanned_bytes) || 0;
  const totalFiles =
    (scanning ? liveProgress?.scanned_files : scanResult?.total_files) || 0;

  const diskInfo = scanResult?.disk_info || drives[0] || null;
  const usedRatioDots = diskInfo
    ? Math.round((diskInfo.used_bytes / Math.max(diskInfo.total_bytes, 1)) * 10)
    : 5;

  const maxLargeSize = useMemo(
    () => filteredLargeFiles.reduce((m, x) => (x.size > m ? x.size : m), 1),
    [filteredLargeFiles]
  );
  const maxFolderSize = useMemo(
    () => filteredFolders.reduce((m, x) => (x.size > m ? x.size : m), 1),
    [filteredFolders]
  );
  const maxProjectSize = useMemo(
    () => filteredProjects.reduce((m, x) => (x.size > m ? x.size : m), 1),
    [filteredProjects]
  );
  const maxCleanupSize = useMemo(
    () => filteredCleanup.reduce((m, x) => (x.size > m ? x.size : m), 1),
    [filteredCleanup]
  );

  const markedTotalBytes = useMemo(() => {
    let sum = 0;
    const allItems: { path: string; size: number }[] = [
      ...(scanResult?.large_files ?? []),
      ...currentFolders,
      ...(scanResult?.projects ?? []),
      ...cleanupItems,
    ];
    const map = new Map(allItems.map((i) => [i.path, i.size]));
    markedPaths.forEach((p) => {
      sum += map.get(p) || 0;
    });
    return sum;
  }, [markedPaths, scanResult, currentFolders, cleanupItems]);

  const tabHeroTitle: Record<TabId, string> = {
    grandes: 'Archivos grandes',
    carpetas: 'Explorador de carpetas',
    proyectos: 'Proyectos y dependencias limpiables',
    limpieza: 'Cachés y limpieza rápida',
    apps: 'Aplicaciones instaladas',
  };

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <div className="tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`tab-btn ${activeTab === t.id ? 'active' : ''}`}
              onClick={() => {
                setActiveTab(t.id);
                setCursorIndex(0);
              }}
            >
              <span>{t.label}</span>
              <span className="kbd-badge">{t.key}</span>
            </button>
          ))}
        </div>

        <div className="topbar-right">
          <select
            value={rootPath}
            onChange={(e) => runScan(e.target.value)}
            style={{
              background: '#141418',
              border: '1px solid #232329',
              color: '#d4d4d8',
              borderRadius: 6,
              padding: '4px 8px',
              fontSize: 12,
              maxWidth: 200,
            }}
            title="Cambiar carpeta o disco a analizar"
          >
            {rootPath && !drives.some((d) => d.mount_point === rootPath) && (
              <option value={rootPath}>{rootPath}</option>
            )}
            {drives.map((d) => (
              <option key={d.mount_point} value={d.mount_point}>
                Disco {d.mount_point} ({formatBytes(d.available_bytes)} libres)
              </option>
            ))}
          </select>

          {scanning ? (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                invoke('cancel_scan').catch(() => {});
                setScanning(false);
              }}
            >
              <X size={13} />
              <span>Cancelar</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => runScan(rootPath)}
            >
              <RefreshCw size={13} />
              <span>Analizar</span>
            </button>
          )}

          {diskInfo && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>{formatBytes(diskInfo.available_bytes)} libres</span>
              <div className="disk-dots">
                {Array.from({ length: 10 }).map((_, i) => (
                  <span
                    key={i}
                    className={`disk-dot ${i < usedRatioDots ? 'used' : ''}`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="main-content">
        <div className="hero-header">
          <div>
            <div className="hero-subtitle">{tabHeroTitle[activeTab]}</div>
            <div className="hero-stats">
              <span className="hero-size">{formatBytes(totalScannedBytes)}</span>
              <span className="hero-meta">
                {scanning
                  ? `Analizando ${rootPath}... ${formatNumber(totalFiles)} archivos`
                  : `${formatNumber(totalFiles)} archivos analizados en ${rootPath}`}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {markedPaths.size > 0 && (
              <button
                type="button"
                className="btn-danger"
                disabled={deleting}
                style={{ opacity: deleting ? 0.6 : 1 }}
                onClick={handleMoveMarkedToTrash}
              >
                <Trash2 size={13} />
                <span>
                  {deleting
                    ? 'Eliminando...'
                    : `Enviar ${markedPaths.size} a papelera (${formatBytes(markedTotalBytes)})`}
                </span>
              </button>
            )}

            {groupByCategory && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setGroupByCategory(false)}
                title="Desactivar agrupación por categoría"
              >
                <span className="kbd-badge">c</span>
                <span>agrupado</span>
              </button>
            )}

            <button
              type="button"
              className="btn-ghost"
              onClick={() =>
                setSortMode((m) => (m === 'size' ? 'name' : m === 'name' ? 'date' : 'size'))
              }
              title="Cambiar orden (tecla s)"
            >
              <span className="kbd-badge">s</span>
              <span>
                {sortMode === 'size' ? 'tamaño' : sortMode === 'name' ? 'nombre' : 'fecha'}
              </span>
            </button>
          </div>
        </div>

        {/* Disk Waffle Map */}
        <WaffleMap
          categories={categories}
          diskInfo={diskInfo}
          totalScannedBytes={totalScannedBytes}
          scanning={scanning}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
        />

        {/* Contextual Toolbar */}
        {(showFilter || filterText || activeTab === 'carpetas' || selectedCategory) && (
          <div className="toolbar-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
              {activeTab === 'carpetas' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {folderStack.length > 1 && (
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => navigateFolderUp()}
                    >
                      <ArrowLeft size={13} />
                    </button>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                    {folderStack.map((item, idx) => (
                      <React.Fragment key={item.path}>
                        {idx > 0 && <span style={{ color: '#5c5c66' }}>/</span>}
                        <button
                          type="button"
                          onClick={() => navigateFolderUp(idx)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: idx === folderStack.length - 1 ? '#f4f4f5' : '#8e8e98',
                            cursor: 'pointer',
                            fontSize: 12,
                          }}
                        >
                          {item.name}
                        </button>
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}

              {(showFilter || filterText) && (
                <input
                  ref={filterInputRef}
                  className="filter-input"
                  placeholder="Filtrar por nombre o ruta..."
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                />
              )}

              {selectedCategory && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setSelectedCategory(null)}
                >
                  <span>Filtro: {categories.find((c) => c.id === selectedCategory)?.name}</span>
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        )}

        {deleting && trashProgress && (
          <div
            style={{
              padding: '10px 14px',
              background: '#16161c',
              border: '1px solid #2b2b36',
              borderRadius: 8,
              marginBottom: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                marginBottom: 6,
                color: '#e4e4e7',
              }}
            >
              <span>
                Moviendo a la papelera ({trashProgress.current} / {trashProgress.total}) ·{' '}
                <strong style={{ color: '#f87171' }}>{trashProgress.current_name}</strong>
              </span>
              <span style={{ color: '#a1a1aa' }}>
                {Math.round(
                  (trashProgress.current / Math.max(trashProgress.total, 1)) * 100
                )}
                %
              </span>
            </div>
            <div
              style={{
                width: '100%',
                height: 6,
                background: '#23232c',
                borderRadius: 999,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${Math.max(
                    4,
                    Math.round(
                      (trashProgress.current / Math.max(trashProgress.total, 1)) * 100
                    )
                  )}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #ef4444, #f97316)',
                  transition: 'width 0.15s ease',
                }}
              />
            </div>
          </div>
        )}

        {statusMsg && (
          <div
            style={{
              padding: '8px 12px',
              background: '#052e16',
              border: '1px solid #166534',
              borderRadius: 6,
              color: '#bbf7d0',
              marginBottom: 8,
              display: 'flex',
              justifyContent: 'space-between',
            }}
          >
            <span>{statusMsg}</span>
            <button
              type="button"
              onClick={() => setStatusMsg(null)}
              style={{ background: 'none', border: 'none', color: '#bbf7d0', cursor: 'pointer' }}
            >
              ✕
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            style={{
              padding: '8px 12px',
              background: '#450a0a',
              border: '1px solid #7f1d1d',
              borderRadius: 6,
              color: '#fecaca',
              marginBottom: 8,
              display: 'flex',
              justifyContent: 'space-between',
            }}
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              style={{ background: 'none', border: 'none', color: '#fecaca', cursor: 'pointer' }}
            >
              ✕
            </button>
          </div>
        )}

        {/* Active Tab List */}
        <div className="list-scroll">
          {activeTab === 'grandes' &&
            filteredLargeFiles.map((file: LargeFileEntry, idx: number) => {
              const color = CATEGORY_COLORS[file.category] || '#71717a';
              const pct = Math.max(2, (file.size / maxLargeSize) * 100);
              const isMarked = markedPaths.has(file.path);
              return (
                <div
                  key={file.path}
                  className={`list-row ${cursorIndex === idx ? 'cursor' : ''} ${
                    isMarked ? 'marked' : ''
                  }`}
                  onClick={() => {
                    setCursorIndex(idx);
                    toggleMark(file.path);
                  }}
                  onDoubleClick={() =>
                    invoke('reveal_in_explorer', { path: file.path }).catch(() => {})
                  }
                >
                  <div className="row-icon">
                    <CategoryIcon category={file.category} color={color} />
                  </div>
                  <div className="row-main">
                    <div className="row-title-line">
                      <span className="row-name">{file.name}</span>
                      <span className="row-badge" style={{ color }}>
                        {file.category_label}
                      </span>
                    </div>
                    <div className="row-sub">{file.parent_dir}</div>
                    <div className="row-bar-track">
                      <div
                        className="row-bar-fill"
                        style={{ width: `${pct}%`, backgroundColor: color }}
                      />
                    </div>
                  </div>
                  <div className="row-right">
                    <span className="row-date">{formatRelativeDate(file.modified_secs)}</span>
                    <span className="row-size">{formatBytes(file.size)}</span>
                  </div>
                </div>
              );
            })}

          {activeTab === 'carpetas' &&
            (loadingFolders ? (
              <div style={{ padding: 24, color: '#8e8e98' }}>Cargando subcarpetas...</div>
            ) : (
              filteredFolders.map((folder: FolderEntry, idx: number) => {
                const pct = Math.max(2, (folder.size / maxFolderSize) * 100);
                const isMarked = markedPaths.has(folder.path);
                return (
                  <div
                    key={folder.path}
                    className={`list-row ${cursorIndex === idx ? 'cursor' : ''} ${
                      isMarked ? 'marked' : ''
                    }`}
                    onClick={() => {
                      setCursorIndex(idx);
                      toggleMark(folder.path);
                    }}
                    onDoubleClick={() => openFolder(folder)}
                  >
                    <div className="row-icon">
                      <Folder size={15} style={{ color: '#3b82f6' }} />
                    </div>
                    <div className="row-main">
                      <div className="row-title-line">
                        <span className="row-name">{folder.name}</span>
                        <span className="row-badge" style={{ color: '#94a3b8' }}>
                          {formatNumber(folder.file_count)} archivos
                        </span>
                      </div>
                      <div className="row-sub">{folder.path}</div>
                      <div className="row-bar-track">
                        <div
                          className="row-bar-fill"
                          style={{ width: `${pct}%`, backgroundColor: '#3b82f6' }}
                        />
                      </div>
                    </div>
                    <div className="row-right">
                      <span className="row-date">{formatRelativeDate(folder.modified_secs)}</span>
                      <span className="row-size">{formatBytes(folder.size)}</span>
                    </div>
                  </div>
                );
              })
            ))}

          {activeTab === 'proyectos' &&
            (filteredProjects.length === 0 ? (
              <div style={{ padding: 24, color: '#8e8e98' }}>
                {scanning
                  ? 'Buscando node_modules, target, .venv y builds...'
                  : 'No se encontraron artefactos pesados de proyectos en esta ruta.'}
              </div>
            ) : (
              filteredProjects.map((proj: ProjectCleanable, idx: number) => {
                const pct = Math.max(2, (proj.size / maxProjectSize) * 100);
                const isMarked = markedPaths.has(proj.path);
                return (
                  <div
                    key={proj.path}
                    className={`list-row ${cursorIndex === idx ? 'cursor' : ''} ${
                      isMarked ? 'marked' : ''
                    }`}
                    onClick={() => {
                      setCursorIndex(idx);
                      toggleMark(proj.path);
                    }}
                    onDoubleClick={() =>
                      invoke('reveal_in_explorer', { path: proj.path }).catch(() => {})
                    }
                  >
                    <div className="row-icon">
                      <Code2 size={15} style={{ color: '#22c55e' }} />
                    </div>
                    <div className="row-main">
                      <div className="row-title-line">
                        <span className="row-name">{proj.project_name}</span>
                        <span className="row-badge" style={{ color: '#22c55e' }}>
                          {proj.kind}
                        </span>
                      </div>
                      <div className="row-sub">{proj.path}</div>
                      <div className="row-bar-track">
                        <div
                          className="row-bar-fill"
                          style={{ width: `${pct}%`, backgroundColor: '#22c55e' }}
                        />
                      </div>
                    </div>
                    <div className="row-right">
                      <span className="row-date">{formatRelativeDate(proj.modified_secs)}</span>
                      <span className="row-size">{formatBytes(proj.size)}</span>
                    </div>
                  </div>
                );
              })
            ))}

          {activeTab === 'limpieza' &&
            (loadingCleanup ? (
              <div style={{ padding: 24, color: '#8e8e98' }}>Analizando cachés del sistema...</div>
            ) : filteredCleanup.length === 0 ? (
              <div style={{ padding: 24, color: '#8e8e98' }}>
                No se detectaron cachés temporales pendientes de limpiar.
              </div>
            ) : (
              filteredCleanup.map((item: CleanupItem, idx: number) => {
                const pct = Math.max(2, (item.size / maxCleanupSize) * 100);
                const isMarked = markedPaths.has(item.path);
                return (
                  <div
                    key={item.id}
                    className={`list-row ${cursorIndex === idx ? 'cursor' : ''} ${
                      isMarked ? 'marked' : ''
                    }`}
                    onClick={() => {
                      setCursorIndex(idx);
                      toggleMark(item.path);
                    }}
                  >
                    <div className="row-icon">
                      <Sparkles size={15} style={{ color: '#eab308' }} />
                    </div>
                    <div className="row-main">
                      <div className="row-title-line">
                        <span className="row-name">{item.name}</span>
                        <span className="row-badge" style={{ color: '#eab308' }}>
                          {item.category}
                        </span>
                      </div>
                      <div className="row-sub">
                        {item.description} · {item.path}
                      </div>
                      <div className="row-bar-track">
                        <div
                          className="row-bar-fill"
                          style={{ width: `${pct}%`, backgroundColor: '#eab308' }}
                        />
                      </div>
                    </div>
                    <div className="row-right">
                      <span className="row-date">{formatNumber(item.file_count)} arch.</span>
                      <span className="row-size">{formatBytes(item.size)}</span>
                    </div>
                  </div>
                );
              })
            ))}

          {activeTab === 'apps' &&
            (loadingApps ? (
              <div style={{ padding: 24, color: '#8e8e98' }}>Leyendo aplicaciones instaladas...</div>
            ) : (
              filteredApps.map((app: AppEntry, idx: number) => (
                <div
                  key={`${app.name}-${idx}`}
                  className={`list-row ${cursorIndex === idx ? 'cursor' : ''}`}
                  onClick={() => setCursorIndex(idx)}
                  onDoubleClick={() => {
                    if (app.install_location) {
                      invoke('reveal_in_explorer', { path: app.install_location }).catch(() => {});
                    }
                  }}
                >
                  <div className="row-icon">
                    <HardDrive size={15} style={{ color: '#3b82f6' }} />
                  </div>
                  <div className="row-main">
                    <div className="row-title-line">
                      <span className="row-name">{app.name}</span>
                      {app.version && (
                        <span className="row-badge" style={{ color: '#94a3b8' }}>
                          v{app.version}
                        </span>
                      )}
                    </div>
                    <div className="row-sub">
                      {app.publisher || 'Editor desconocido'}
                      {app.install_location ? ` · ${app.install_location}` : ''}
                    </div>
                  </div>
                  <div className="row-right">
                    <span className="row-size">
                      {app.size > 0 ? formatBytes(app.size) : '—'}
                    </span>
                  </div>
                </div>
              ))
            ))}
        </div>
      </main>

      {/* Bottom Shortcut Bar */}
      <footer className="footer-bar">
        <div className="footer-shortcuts">
          <span className="shortcut-item">
            <span className="kbd-badge">↑↓</span> mover
          </span>
          <span className="shortcut-item">
            <span className="kbd-badge">↵</span> mostrar
          </span>
          <span className="shortcut-item">
            <span className="kbd-badge">espacio</span> marcar
          </span>
          <span className="shortcut-item">
            <span className="kbd-badge">⌫</span> papelera
          </span>
          <span
            className="shortcut-item"
            style={{ cursor: 'pointer' }}
            onClick={() => {
              setShowFilter((v) => !v);
              setTimeout(() => filterInputRef.current?.focus(), 20);
            }}
          >
            <span className="kbd-badge">/</span> filtrar
          </span>
          <span
            className="shortcut-item"
            style={{ cursor: 'pointer' }}
            onClick={() => setGroupByCategory((g) => !g)}
          >
            <span className="kbd-badge">c</span> agrupar
          </span>
          <span
            className="shortcut-item"
            style={{ cursor: 'pointer' }}
            onClick={() => setShowShortcuts(true)}
          >
            <span className="kbd-badge">?</span> atajos
          </span>
        </div>

        <span>Jul-Disk · Motor Rust</span>
      </footer>

      {/* Keyboard Shortcuts Modal */}
      {showShortcuts && (
        <div className="modal-backdrop" onClick={() => setShowShortcuts(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
              <h3 style={{ fontSize: 15, fontWeight: 600 }}>Atajos de teclado</h3>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setShowShortcuts(false)}
              >
                Esc
              </button>
            </div>
            <div style={{ display: 'grid', gap: 8, fontSize: 12.5 }}>
              {[
                ['1 – 5', 'Cambiar entre pestañas'],
                ['↑ / ↓', 'Mover selección en la lista'],
                ['Espacio', 'Marcar o desmarcar elemento para papelera'],
                ['Enter', 'Abrir carpeta o mostrar en el Explorador'],
                ['Backspace / Supr', 'Enviar elementos marcados a la Papelera'],
                ['/', 'Abrir filtro rápido de búsqueda'],
                ['s', 'Cambiar orden (tamaño / nombre / fecha)'],
                ['c', 'Agrupar archivos por categoría'],
              ].map(([k, desc]) => (
                <div
                  key={k}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '4px 0',
                    borderBottom: '1px solid #1f1f26',
                  }}
                >
                  <span style={{ color: '#a1a1aa' }}>{desc}</span>
                  <span className="kbd-badge">{k}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
