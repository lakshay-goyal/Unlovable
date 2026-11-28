export interface ExplorerFile {
  path: string;
  content: string;
  language?: string;
}

export interface FolderExplorerProps {
  files?: ExplorerFile[];
  onFileSelect?: (file: ExplorerFile) => void;
  selectedFile?: string;
}

export interface ExplorerItem {
  name: string;
  path: string;
  language?: string;
  content?: string;
  children?: string[];
}

export interface TreeItemProps {
  item: ExplorerItem;
  items: Record<string, ExplorerItem>;
  level: number;
  selectedFile: string | undefined;
  visibleExpandedItems: Set<string>;
  onToggleExpanded: (itemId: string) => void;
  onFileSelect: ((file: ExplorerFile) => void) | undefined;
}
