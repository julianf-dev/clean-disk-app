import React, { useMemo } from 'react';
import { CategoryId, CategorySummary, DiskInfo } from '../types';
import { formatBytes } from '../utils';

interface WaffleMapProps {
  categories: CategorySummary[];
  diskInfo: DiskInfo | null;
  totalScannedBytes: number;
  scanning: boolean;
  selectedCategory: CategoryId | null;
  onSelectCategory: (cat: CategoryId | null) => void;
}

const COLS = 50;
const ROWS = 7;
const TOTAL_CELLS = COLS * ROWS; // 350 blocks

export const WaffleMap: React.FC<WaffleMapProps> = React.memo(({
  categories,
  diskInfo,
  totalScannedBytes,
  scanning,
  selectedCategory,
  onSelectCategory,
}) => {
  const { cells, otherUsedBytes, freeBytes } = useMemo(() => {
    const totalDisk =
      diskInfo && diskInfo.total_bytes > 0
        ? diskInfo.total_bytes
        : Math.max(totalScannedBytes, 1);
    const available = diskInfo ? diskInfo.available_bytes : 0;
    const usedOnDisk = diskInfo ? diskInfo.used_bytes : totalScannedBytes;
    const unscannedUsed = Math.max(0, usedOnDisk - totalScannedBytes);

    const freeCount =
      diskInfo && diskInfo.total_bytes > 0
        ? Math.min(TOTAL_CELLS, Math.max(0, Math.round((available / totalDisk) * TOTAL_CELLS)))
        : 0;
    const usedTarget = Math.max(0, TOTAL_CELLS - freeCount);

    const blocks: { color: string; border?: string; label: string; categoryId?: CategoryId }[] = [];

    for (const cat of categories) {
      if (cat.bytes <= 0 || blocks.length >= usedTarget) continue;
      const rawCount = Math.round((cat.bytes / totalDisk) * TOTAL_CELLS);
      const count = cat.bytes > totalDisk * 0.0015 ? Math.max(1, rawCount) : rawCount;
      for (let i = 0; i < count && blocks.length < usedTarget; i++) {
        blocks.push({
          color: cat.color,
          label: `${cat.name}: ${formatBytes(cat.bytes)}`,
          categoryId: cat.id,
        });
      }
    }

    while (blocks.length < usedTarget) {
      blocks.push({
        color: '#27272e',
        label: scanning
          ? `Analizando: ${formatBytes(unscannedUsed)}`
          : `Sistema / Otros del disco: ${formatBytes(unscannedUsed)}`,
      });
    }

    while (blocks.length < TOTAL_CELLS) {
      blocks.push({
        color: '#15151a',
        border: '1px solid #1e1e26',
        label: `Libre: ${formatBytes(available)}`,
      });
    }

    return {
      cells: blocks,
      otherUsedBytes: unscannedUsed,
      freeBytes: available,
    };
  }, [categories, diskInfo, totalScannedBytes, scanning]);

  return (
    <div className="waffle-container">
      <div
        className="waffle-grid"
        style={{ gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))` }}
      >
        {cells.map((cell, idx) => {
          const dimmed =
            selectedCategory !== null &&
            cell.categoryId !== undefined &&
            cell.categoryId !== selectedCategory;
          return (
            <div
              key={idx}
              className="waffle-cell"
              title={cell.label}
              style={{
                backgroundColor: cell.color,
                border: cell.border || 'none',
                opacity: dimmed ? 0.25 : 1,
                cursor: cell.categoryId ? 'pointer' : 'default',
              }}
              onClick={() => {
                if (cell.categoryId) {
                  onSelectCategory(
                    selectedCategory === cell.categoryId ? null : cell.categoryId
                  );
                }
              }}
            />
          );
        })}
      </div>

      <div className="legend-row">
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`legend-item ${selectedCategory === cat.id ? 'selected' : ''}`}
            style={{
              background: selectedCategory === cat.id ? '#1f1f26' : 'transparent',
              border: 'none',
            }}
            onClick={() =>
              onSelectCategory(selectedCategory === cat.id ? null : cat.id)
            }
          >
            <span className="legend-swatch" style={{ backgroundColor: cat.color }} />
            <span>{cat.name}</span>
            <span className="legend-size">{formatBytes(cat.bytes)}</span>
          </button>
        ))}

        <div className="legend-item" style={{ cursor: 'default' }}>
          <span className="legend-swatch" style={{ backgroundColor: '#27272e' }} />
          <span>{scanning ? 'Analizando' : 'Sistema'}</span>
          <span className="legend-size">{formatBytes(otherUsedBytes)}</span>
        </div>

        <div className="legend-item" style={{ cursor: 'default' }}>
          <span
            className="legend-swatch"
            style={{ backgroundColor: '#15151a', border: '1px solid #2a2a35' }}
          />
          <span>Libre</span>
          <span className="legend-size">{formatBytes(freeBytes)}</span>
        </div>
      </div>
    </div>
  );
});
