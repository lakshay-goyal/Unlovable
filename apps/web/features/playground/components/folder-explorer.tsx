'use client';

import { cn } from '@repo/ui-web/lib/utils';
import { ChevronRightIcon, FolderIcon, FolderOpenIcon } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';

import { FileTypeIcon } from './file-type-icon';

import type { ReactNode } from 'react';

export interface ExplorerFile {
  path: string;
  content: string;
  language?: string;
}

interface FolderExplorerProps {
  files?: ExplorerFile[];
  onFileSelect?: (file: ExplorerFile) => void;
  selectedFile?: string;
}

interface ExplorerItem {
  name: string;
  path: string;
  language?: string;
  content?: string;
  children?: string[];
}

const ROOT_ITEM_ID = 'root';

interface TreeItemProps {
  item: ExplorerItem;
  items: Record<string, ExplorerItem>;
  level: number;
  selectedFile: string | undefined;
  visibleExpandedItems: Set<string>;
  onToggleExpanded: (itemId: string) => void;
  onFileSelect: ((file: ExplorerFile) => void) | undefined;
}

const TreeItem = ({
  item,
  items,
  level,
  selectedFile,
  visibleExpandedItems,
  onToggleExpanded,
  onFileSelect,
}: TreeItemProps): ReactNode => {
  const isFolder = Boolean(item.children?.length);
  const isSelected = selectedFile === item.path;
  const isExpanded = visibleExpandedItems.has(item.path);

  const handleFileSelect = onFileSelect;
  const handleToggleExpanded = onToggleExpanded;

  const handleClick = useCallback(() => {
    if (isFolder) {
      handleToggleExpanded(item.path);
      return;
    }

    if (item.content !== undefined) {
      handleFileSelect?.({
        path: item.path,
        content: item.content,
        language: item.language ?? getLanguageFromPath(item.path),
      });
    }
  }, [isFolder, item, handleFileSelect, handleToggleExpanded]);

  return (
    <div>
      <div style={{ paddingLeft: `${level * 12}px` }}>
        <button
          aria-current={isSelected ? 'true' : undefined}
          aria-expanded={isFolder ? isExpanded : undefined}
          className={cn(
            'focus-visible:shadow-glow flex h-8 w-full items-center gap-2 rounded-xl px-2 text-left text-[13px] transition-colors focus-visible:outline-none',
            isSelected
              ? 'bg-coral-soft text-ink font-medium shadow-[inset_0_0_0_1px_rgb(255_106_61/0.18)]'
              : 'text-ink-soft hover:bg-cream-deep/70 hover:text-ink'
          )}
          onClick={handleClick}
          type="button"
        >
          {isFolder ? (
            <>
              <ChevronRightIcon
                className={cn(
                  'text-ink-faint -mr-1 size-3.5 shrink-0 transition-transform',
                  isExpanded && 'rotate-90'
                )}
                aria-hidden="true"
              />
              {isExpanded ? (
                <FolderOpenIcon
                  className="text-sun fill-sun-soft size-4 shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <FolderIcon className="text-sun fill-sun-soft size-4 shrink-0" aria-hidden="true" />
              )}
            </>
          ) : (
            <FileTypeIcon className="ml-2.5" path={item.path} />
          )}
          <span className="truncate">{item.name}</span>
        </button>
      </div>
      {isFolder && isExpanded && item.children ? (
        <div>
          {item.children.map((childId) => (
            <TreeItem
              key={childId}
              // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
              item={items[childId]!}
              items={items}
              level={level + 1}
              onFileSelect={handleFileSelect}
              onToggleExpanded={handleToggleExpanded}
              selectedFile={selectedFile}
              visibleExpandedItems={visibleExpandedItems}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
};

export const FolderExplorer = ({ files = [], onFileSelect, selectedFile }: FolderExplorerProps) => {
  const [expandedItems, setExpandedItems] = useState<Set<string>>(() => new Set([ROOT_ITEM_ID]));
  const { isReady, items, rootChildrenIds } = useMemo(() => buildExplorerTree(files), [files]);
  const visibleExpandedItems = useMemo(() => {
    const next = new Set(expandedItems);
    next.add(ROOT_ITEM_ID);

    if (!selectedFile) {
      return next;
    }

    getParentPaths(selectedFile).forEach((parentPath) => next.add(parentPath));

    return next;
  }, [expandedItems, selectedFile]);

  const handleToggleExpanded = useCallback((itemId: string) => {
    setExpandedItems((current) => {
      const next = new Set(current);

      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }

      return next;
    });
  }, []);

  if (!files.length) {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <div className="text-ink-faint flex flex-col items-center gap-2 text-sm">
          <span className="bg-cream-deep animate-shimmer h-2 w-24 rounded-full bg-[linear-gradient(90deg,var(--color-cream-deep)_0%,var(--color-paper)_50%,var(--color-cream-deep)_100%)] bg-[length:200%_100%]" />
          Waiting for files...
        </div>
      </div>
    );
  }

  if (!isReady || rootChildrenIds.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <div className="text-ink-faint text-sm">No files found</div>
      </div>
    );
  }

  const handleFileSelect = onFileSelect;

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 [scrollbar-width:thin] overflow-auto p-2">
        {rootChildrenIds.map((childId) => (
          <TreeItem
            key={childId}
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            item={items[childId]!}
            items={items}
            level={0}
            onFileSelect={handleFileSelect}
            onToggleExpanded={handleToggleExpanded}
            selectedFile={selectedFile}
            visibleExpandedItems={visibleExpandedItems}
          />
        ))}
      </div>
    </div>
  );
};

function buildExplorerTree(files: ExplorerFile[]) {
  const parsedFiles = files.filter((file) => file.path);

  if (!parsedFiles.length) {
    return {
      isReady: false,
      items: {} as Record<string, ExplorerItem>,
      rootChildrenIds: [] as string[],
    };
  }

  const items: Record<string, ExplorerItem> = {
    [ROOT_ITEM_ID]: {
      name: 'root',
      path: '',
      children: [],
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  const rootItem = items[ROOT_ITEM_ID]!;
  const rootChildrenIds = rootItem.children ?? [];

  parsedFiles.forEach((file) => {
    const parts = file.path.split('/').filter(Boolean);
    let currentPath = '';

    parts.forEach((part, index) => {
      const isLast = index === parts.length - 1;
      const parentPath = currentPath;
      currentPath = currentPath ? `${currentPath}/${part}` : part;

      if (!items[currentPath]) {
        items[currentPath] = {
          name: part,
          path: currentPath,
          children: isLast ? undefined : [],
          language: isLast ? (file.language ?? getLanguageFromPath(file.path)) : undefined,
          content: isLast ? file.content : undefined,
        };
      } else if (isLast) {
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        const currentItem = items[currentPath]!;
        currentItem.content = file.content;
        currentItem.language = file.language ?? getLanguageFromPath(file.path);
      }

      if (parentPath) {
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        const parentItem = items[parentPath]!;
        parentItem.children ??= [];
        if (!parentItem.children.includes(currentPath)) {
          parentItem.children.push(currentPath);
        }
      } else if (!rootChildrenIds.includes(currentPath)) {
        rootChildrenIds.push(currentPath);
      }
    });
  });

  Object.values(items).forEach((item) => {
    item.children?.sort((a, b) => {
      const aIsFile = !items[a]?.children?.length;
      const bIsFile = !items[b]?.children?.length;

      if (aIsFile !== bIsFile) {
        return aIsFile ? 1 : -1;
      }

      return (items[a]?.name ?? '').localeCompare(items[b]?.name ?? '');
    });
  });

  return { isReady: true, items, rootChildrenIds };
}

function getParentPaths(filePath: string) {
  const parts = filePath.split('/').filter(Boolean);

  return parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('/'));
}

export function getLanguageFromPath(filePath: string) {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  const langMap: Record<string, string> = {
    css: 'css',
    html: 'html',
    js: 'javascript',
    jsx: 'javascript',
    json: 'json',
    md: 'markdown',
    py: 'python',
    sh: 'shell',
    ts: 'typescript',
    tsx: 'typescript',
  };

  return langMap[ext] || 'plaintext';
}
