"use client";

import { FileIcon, FolderIcon, FolderOpenIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";

import { cn } from "@repo/ui-web/lib/utils";

export type ExplorerFile = {
  path: string;
  content: string;
  language?: string;
};

type FolderExplorerProps = {
  files?: ExplorerFile[];
  onFileSelect?: (file: ExplorerFile) => void;
  selectedFile?: string;
};

type ExplorerItem = {
  name: string;
  path: string;
  language?: string;
  content?: string;
  children?: string[];
};

const ROOT_ITEM_ID = "root";

export function FolderExplorer({
  files = [],
  onFileSelect,
  selectedFile,
}: FolderExplorerProps) {
  const [expandedItems, setExpandedItems] = useState<Set<string>>(
    () => new Set([ROOT_ITEM_ID]),
  );
  const { isReady, items, rootChildrenIds } = useMemo(
    () => buildExplorerTree(files),
    [files],
  );
  const visibleExpandedItems = useMemo(() => {
    const next = new Set(expandedItems);
    next.add(ROOT_ITEM_ID);

    if (!selectedFile) {
      return next;
    }

    getParentPaths(selectedFile).forEach((parentPath) => next.add(parentPath));

    return next;
  }, [expandedItems, selectedFile]);

  function toggleExpanded(itemId: string) {
    setExpandedItems((current) => {
      const next = new Set(current);

      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }

      return next;
    });
  }

  function renderTreeItem(itemId: string, level = 0): ReactNode {
    const item = items[itemId];

    if (!item) {
      return null;
    }

    const isFolder = Boolean(item.children?.length);
    const isSelected = selectedFile === item.path;
    const isExpanded = visibleExpandedItems.has(itemId);

    return (
      <div key={itemId}>
        <div style={{ paddingLeft: `${level * 14}px` }}>
          <button
            className={cn(
              "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm transition-colors hover:bg-[#f4f4f2]",
              isSelected
                ? "bg-[#fff2ed] text-[#ff4b0a] ring-1 ring-[#ff4b0a]/15"
                : "text-[#5f5f5a]",
            )}
            onClick={() => {
              if (isFolder) {
                toggleExpanded(itemId);
                return;
              }

              if (item.content !== undefined) {
                onFileSelect?.({
                  path: item.path,
                  content: item.content,
                  language: item.language ?? getLanguageFromPath(item.path),
                });
              }
            }}
            type="button"
          >
            {isFolder ? (
              isExpanded ? (
                <FolderOpenIcon className="size-4 shrink-0 text-[#898989]" />
              ) : (
                <FolderIcon className="size-4 shrink-0 text-[#898989]" />
              )
            ) : (
              <FileIcon className="size-4 shrink-0 text-[#a4a4a0]" />
            )}
            <span className="truncate">{item.name}</span>
          </button>
        </div>
        {isFolder && isExpanded && item.children ? (
          <div>
            {item.children.map((childId) => renderTreeItem(childId, level + 1))}
          </div>
        ) : null}
      </div>
    );
  }

  if (!files.length) {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <div className="text-sm text-[#898989]">Waiting for files...</div>
      </div>
    );
  }

  if (!isReady || rootChildrenIds.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-4">
        <div className="text-sm text-[#898989]">No files found</div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-auto p-2">
        {rootChildrenIds.map((childId) => renderTreeItem(childId))}
      </div>
    </div>
  );
}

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
      name: "root",
      path: "",
      children: [],
    },
  };
  const rootItem = items[ROOT_ITEM_ID]!;
  const rootChildrenIds = rootItem.children ?? [];

  parsedFiles.forEach((file) => {
    const parts = file.path.split("/").filter(Boolean);
    let currentPath = "";

    parts.forEach((part, index) => {
      const isLast = index === parts.length - 1;
      const parentPath = currentPath;
      currentPath = currentPath ? `${currentPath}/${part}` : part;

      if (!items[currentPath]) {
        items[currentPath] = {
          name: part,
          path: currentPath,
          children: isLast ? undefined : [],
          language: isLast
            ? file.language ?? getLanguageFromPath(file.path)
            : undefined,
          content: isLast ? file.content : undefined,
        };
      } else if (isLast) {
        const currentItem = items[currentPath]!;
        currentItem.content = file.content;
        currentItem.language =
          file.language ?? getLanguageFromPath(file.path);
      }

      if (parentPath) {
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

      return (items[a]?.name ?? "").localeCompare(items[b]?.name ?? "");
    });
  });

  return { isReady: true, items, rootChildrenIds };
}

function getParentPaths(filePath: string) {
  const parts = filePath.split("/").filter(Boolean);

  return parts
    .slice(0, -1)
    .map((_, index) => parts.slice(0, index + 1).join("/"));
}

export function getLanguageFromPath(filePath: string) {
  const ext = filePath.split(".").pop()?.toLowerCase() || "";
  const langMap: Record<string, string> = {
    css: "css",
    html: "html",
    js: "javascript",
    jsx: "javascript",
    json: "json",
    md: "markdown",
    py: "python",
    sh: "shell",
    ts: "typescript",
    tsx: "typescript",
  };

  return langMap[ext] || "plaintext";
}
