import dynamic from 'next/dynamic';

import { EditorSkeleton } from '@/shared/components/loading-skeletons';

export const MonacoEditor = dynamic(async () => await import('@monaco-editor/react'), {
  ssr: false,
  loading: () => <EditorSkeleton />,
});
