import { describe, expect, test } from 'bun:test';
import { buildFullAppFilesFromStarterAndGeneratedFiles } from 'code-generation-worker/src/features/code-generation/create/starter-app-files.ts';
import { getStarterFiles } from 'code-generation-worker/src/features/code-generation/sandbox/starter-files.ts';

import { getCodegenPreviewTemplate } from '@repo/utils/constants/generation/codegen';

async function readStarterFilesFor(techStack: 'reactjs' | 'nextjs') {
  const template = getCodegenPreviewTemplate(techStack);
  if (!template) throw new Error(`No preview template for ${techStack}.`);
  return getStarterFiles(template);
}

function contentOf(files: { path: string; content: string }[], path: string): string | undefined {
  return files.find((file) => file.path === path)?.content;
}

describe('buildFullAppFilesFromStarterAndGeneratedFiles', () => {
  // TP01 (R10, E6)
  test('TP01 a generated package.json without react-dom keeps starter and generated dependencies', async () => {
    const starterPackage = JSON.parse(
      contentOf(await readStarterFilesFor('reactjs'), 'package.json') ?? '{}'
    ) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };

    const result = await buildFullAppFilesFromStarterAndGeneratedFiles({
      techStack: 'reactjs',
      generatedFiles: [
        {
          path: 'package.json',
          content: JSON.stringify({
            name: 'pet-adoption',
            dependencies: { react: '^19.0.0', 'lucide-react': '^0.500.0' },
          }),
        },
      ],
    });

    const merged = JSON.parse(contentOf(result.files, 'package.json') ?? '{}') as {
      name: string;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(merged.name).toBe('pet-adoption');
    expect(merged.dependencies['react-dom']).toBe(starterPackage.dependencies['react-dom']);
    expect(merged.dependencies['lucide-react']).toBe('^0.500.0');
    expect(merged.dependencies.react).toBe('^19.0.0');
    expect(merged.devDependencies.vite).toBe(starterPackage.devDependencies.vite);
  });

  // TP02 (R10, E5)
  test('TP02 unsafe generated paths are dropped and reported while safe ones are kept', async () => {
    const result = await buildFullAppFilesFromStarterAndGeneratedFiles({
      techStack: 'reactjs',
      generatedFiles: [
        { path: 'src/App.tsx', content: 'export default function App() { return null; }\n' },
        { path: '../../etc/passwd', content: 'root:x:0:0\n' },
        { path: 'node_modules/x.js', content: 'module.exports = 1;\n' },
      ],
    });

    const paths = result.files.map((file) => file.path);
    expect(result.droppedUnsafePaths).toEqual(['../../etc/passwd', 'node_modules/x.js']);
    expect(contentOf(result.files, 'src/App.tsx')).toBe(
      'export default function App() { return null; }\n'
    );
    expect(paths.some((path) => path.includes('passwd'))).toBe(false);
    expect(paths.some((path) => path.startsWith('node_modules/'))).toBe(false);
  });

  // TP03 (R10, E7)
  test('TP03 for Next.js a generated shadcn button is replaced by the starter file while app/page.tsx overrides the starter page', async () => {
    const starterFiles = await readStarterFilesFor('nextjs');
    const starterButton = contentOf(starterFiles, 'components/ui/button.tsx');
    expect(starterButton).toBeDefined();
    const generatedPage = 'export default function Page() { return <h1>Pets</h1>; }\n';

    const result = await buildFullAppFilesFromStarterAndGeneratedFiles({
      techStack: 'nextjs',
      generatedFiles: [
        { path: 'components/ui/button.tsx', content: 'export const Button = () => null;\n' },
        { path: 'app/page.tsx', content: generatedPage },
      ],
    });

    expect(contentOf(result.files, 'components/ui/button.tsx')).toBe(starterButton);
    expect(contentOf(result.files, 'app/page.tsx')).toBe(generatedPage);
  });

  // TP04 (R10)
  test('TP04 the result is sorted by path and holds every starter file plus every new generated file', async () => {
    const starterFiles = await readStarterFilesFor('reactjs');

    const result = await buildFullAppFilesFromStarterAndGeneratedFiles({
      techStack: 'reactjs',
      generatedFiles: [
        { path: 'src/components/hero.tsx', content: 'export function Hero() { return null; }\n' },
        { path: 'src/data/pets.ts', content: 'export const pets = [];\n' },
      ],
    });

    const paths = result.files.map((file) => file.path);
    const expectedPaths = [
      ...new Set([
        ...starterFiles.map((file) => file.path),
        'src/components/hero.tsx',
        'src/data/pets.ts',
      ]),
    ].sort((left, right) => left.localeCompare(right));
    expect(paths).toEqual(expectedPaths);
    expect(result.starterFileCount).toBe(starterFiles.length);
    expect(result.droppedUnsafePaths).toEqual([]);
  });
  // TP25 (R10, E6)
  test('TP25 a generated package.json that is not valid JSON is kept exactly as generated', async () => {
    const brokenPackageJson =
      '{ "name": "pet-adoption", "dependencies": { "react": "^19.0.0", } }\n';

    const result = await buildFullAppFilesFromStarterAndGeneratedFiles({
      techStack: 'reactjs',
      generatedFiles: [{ path: 'package.json', content: brokenPackageJson }],
    });

    expect(contentOf(result.files, 'package.json')).toBe(brokenPackageJson);
  });
});
