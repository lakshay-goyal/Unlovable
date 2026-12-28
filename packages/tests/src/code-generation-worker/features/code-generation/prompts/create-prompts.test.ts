import { describe, expect, test } from 'bun:test';
import {
  COMPONENT_LIBRARY_INSTRUCTIONS,
  CREATE_CONTINUATION_BOUNDARY_TAG,
  CREATE_PROMPT_VERSION,
  UI_QUALITY_RULES,
  buildCreateGenerationMessages,
  buildCreateGenerationSystemPrompt,
  selectComponentLibraryForPrompt,
} from 'code-generation-worker/src/features/code-generation/prompts/create-prompts.ts';
import { getStarterFiles } from 'code-generation-worker/src/features/code-generation/sandbox/starter-files.ts';

import { CODEGEN_PREVIEW_TEMPLATES } from '@repo/utils/constants/generation/codegen';

import {
  buildCreateJobPayload,
  buildLibraryComponent,
} from '../__test-helpers__/create-job-payload';

const NO_LIBRARY = { included: [], omittedComponentTypes: [], usedCharacters: 0 };

const cdataRule =
  "If a file's content contains the text ]]> write it as ]]]]><![CDATA[> so the CDATA section does not end early.";

describe('create generation prompts', () => {
  // TP05 (R8)
  test('TP05 create messages hold the stack prompt with the CDATA rule and the user JSON with query, plan and meaning', () => {
    const payload = buildCreateJobPayload({ techStack: 'nextjs' });

    const messages = buildCreateGenerationMessages(payload, NO_LIBRARY);

    expect(messages).toHaveLength(2);
    const [systemMessage, userMessage] = messages;
    expect(systemMessage?.role).toBe('system');
    expect(systemMessage?.content).toBe(buildCreateGenerationSystemPrompt('nextjs'));
    expect(systemMessage?.content).toContain(cdataRule);
    expect(systemMessage?.content).toContain('Next.js-specific rules:');
    expect(userMessage?.role).toBe('user');
    const userJson = JSON.parse(userMessage?.content ?? '{}') as Record<string, unknown>;
    expect(userJson.userQuery).toBe(payload.prompt);
    expect(userJson.techStack).toBe('nextjs');
    expect(userJson.mode).toBe(payload.mode);
    expect(userJson.approvedPlan).toEqual(payload.generatedPlan);
    expect(userJson.queryMeaning).toEqual(payload.queryMeaning);
    expect(typeof userJson.requiredOutput).toBe('string');
    expect(userJson.requiredOutput).not.toContain(COMPONENT_LIBRARY_INSTRUCTIONS);
    expect('componentLibrary' in userJson).toBe(false);
  });

  test('TP05 each stack gets its own rules and every stack keeps the CDATA rule', () => {
    const reactPrompt = buildCreateGenerationSystemPrompt('reactjs');
    const nativePrompt = buildCreateGenerationSystemPrompt('react-native');

    expect(reactPrompt).toContain('React-specific rules:');
    expect(reactPrompt).toContain(cdataRule);
    expect(nativePrompt).toContain(cdataRule);
    expect(nativePrompt).not.toContain('React-specific rules:');
    expect(nativePrompt).not.toContain('Next.js-specific rules:');
  });

  test('the create prompt asks for dependencies in package.json, not shell actions that never run', () => {
    const reactPrompt = buildCreateGenerationSystemPrompt('reactjs');

    expect(reactPrompt).toContain('Shell commands are never run');
    expect(reactPrompt).toContain('declare every dependency in package.json');
    expect(reactPrompt).not.toContain('type="shell", type="file"');
  });

  test('TP05 the prompt version and continuation boundary tag are fixed', () => {
    expect(CREATE_PROMPT_VERSION).toBe('create@5');
    expect(CREATE_CONTINUATION_BOUNDARY_TAG).toBe('</boltAction>');
  });

  test('the versions the prompts state are the versions the starters install', async () => {
    const stacks = [
      { techStack: 'reactjs', labels: { react: 'React', vite: 'Vite' } },
      { techStack: 'nextjs', labels: { react: 'React', next: 'Next.js' } },
    ] as const;
    for (const { techStack, labels } of stacks) {
      const files = await getStarterFiles(CODEGEN_PREVIEW_TEMPLATES[techStack]);
      const starter = JSON.parse(
        files.find((file) => file.path === 'package.json')?.content ?? '{}'
      ) as Record<'dependencies' | 'devDependencies', Record<string, string>>;
      const versions = { ...starter.dependencies, ...starter.devDependencies };
      const prompt = buildCreateGenerationSystemPrompt(techStack);
      const statedPackages = { ...labels, typescript: 'TypeScript', tailwindcss: 'Tailwind CSS' };

      for (const [packageName, label] of Object.entries(statedPackages)) {
        const major = versions[packageName]?.match(/\d+/)?.[0];
        expect(prompt).toContain(`${label} ${major}`);
      }
    }
  });

  test('both stacks are told to leave the build config alone and to use import type', () => {
    for (const techStack of ['reactjs', 'nextjs'] as const) {
      const prompt = buildCreateGenerationSystemPrompt(techStack);
      expect(prompt).toMatch(
        /Do not output [^.]*\.config, postcss\.config, tailwind\.config, tsconfig/
      );
      expect(prompt).toContain('Import types with "import type"');
    }
  });

  test('React and Next.js prompts both hold the UI quality bar; other stacks do not', () => {
    expect(buildCreateGenerationSystemPrompt('nextjs')).toContain(UI_QUALITY_RULES);
    expect(buildCreateGenerationSystemPrompt('reactjs')).toContain(UI_QUALITY_RULES);
    expect(buildCreateGenerationSystemPrompt('react-native')).not.toContain(UI_QUALITY_RULES);
    expect(UI_QUALITY_RULES).toContain("Never ship the starter's default grey theme");
  });

  test("the Next.js prompt applies the plan's palette and fonts instead of keeping the starter theme", () => {
    const nextPrompt = buildCreateGenerationSystemPrompt('nextjs');

    expect(nextPrompt).toContain('replace the oklch values of the :root and .dark variables');
    expect(nextPrompt).toContain('Set fonts in app/layout.tsx with next/font/google');
    expect(nextPrompt).not.toContain('only touch app/globals.css when preserving');
  });

  test('the React prompt puts design tokens in src/index.css and adds an icon library', () => {
    const reactPrompt = buildCreateGenerationSystemPrompt('reactjs');

    expect(reactPrompt).toContain(
      'src/index.css keeps the Tailwind import and holds the design tokens'
    );
    expect(reactPrompt).toContain('add lucide-react to package.json');
  });

  test('library components are restyled to the plan theme so sections match', () => {
    expect(COMPONENT_LIBRARY_INSTRUCTIONS).toContain(
      'restyle them with the approved plan theme tokens'
    );
  });

  test('the user message carries the library sources once, with instructions on how to use them', () => {
    const hero = buildLibraryComponent();
    const payload = buildCreateJobPayload({
      generatedPlan: {
        title: 'Pet adoption plan',
        summary: 'A landing page.',
        sections: [],
        components: [hero],
        designMarkdown: '# Design',
      },
    });

    const messages = buildCreateGenerationMessages(
      payload,
      selectComponentLibraryForPrompt(payload.generatedPlan, 120_000)
    );

    const userJson = JSON.parse(messages[1]?.content ?? '{}') as {
      approvedPlan: {
        components: Array<{ content: string; componentType: string }>;
        designMarkdown: string;
      };
      componentLibrary: Array<{
        componentType: string;
        source: string;
        priority: number;
        content: string;
      }>;
      omittedComponentTypes: string[];
      requiredOutput: string;
    };
    expect(userJson.componentLibrary).toEqual([
      {
        componentType: 'HeroSection',
        title: hero.title,
        source: hero.source,
        priority: 1,
        content: hero.content,
      } as (typeof userJson.componentLibrary)[number],
    ]);
    expect(userJson.omittedComponentTypes).toEqual([]);
    expect(userJson.approvedPlan.components[0]?.componentType).toBe('HeroSection');
    expect(userJson.approvedPlan.components[0]?.content).toBe('');
    expect(userJson.approvedPlan.designMarkdown).toBe('# Design');
    expect(userJson.requiredOutput).toContain(COMPONENT_LIBRARY_INSTRUCTIONS);
  });
});

describe('selectComponentLibraryForPrompt', () => {
  test('orders components by priority and includes every one that fits', () => {
    const selection = selectComponentLibraryForPrompt(
      {
        title: 't',
        summary: 's',
        sections: [],
        components: [
          buildLibraryComponent({ componentType: 'Footer', priority: 3, content: 'ccc' }),
          buildLibraryComponent({ componentType: 'HeroSection', priority: 1, content: 'a' }),
          buildLibraryComponent({ componentType: 'Navbar', priority: 2, content: 'bb' }),
        ],
      },
      100
    );

    expect(selection.included.map((entry) => entry.componentType)).toEqual([
      'HeroSection',
      'Navbar',
      'Footer',
    ]);
    expect(selection.omittedComponentTypes).toEqual([]);
    expect(selection.usedCharacters).toBe(6);
  });

  test('never cuts a component: one that does not fit is named as omitted and a smaller later one still goes in', () => {
    const selection = selectComponentLibraryForPrompt(
      {
        title: 't',
        summary: 's',
        sections: [],
        components: [
          buildLibraryComponent({
            componentType: 'HeroSection',
            priority: 1,
            content: 'a'.repeat(6),
          }),
          buildLibraryComponent({ componentType: 'Gallery', priority: 2, content: 'b'.repeat(8) }),
          buildLibraryComponent({ componentType: 'Footer', priority: 3, content: 'c'.repeat(4) }),
        ],
      },
      10
    );

    expect(selection.included.map((entry) => [entry.componentType, entry.content])).toEqual([
      ['HeroSection', 'aaaaaa'],
      ['Footer', 'cccc'],
    ]);
    expect(selection.omittedComponentTypes).toEqual(['Gallery']);
    expect(selection.usedCharacters).toBe(10);
  });

  test('skips components stored without source and plans with no components', () => {
    expect(
      selectComponentLibraryForPrompt(
        {
          title: 't',
          summary: 's',
          sections: [],
          components: [
            buildLibraryComponent({ content: '' }),
            buildLibraryComponent({ content: '  ' }),
          ],
        },
        100
      )
    ).toEqual({ included: [], omittedComponentTypes: [], usedCharacters: 0 });
    expect(
      selectComponentLibraryForPrompt({ title: 't', summary: 's', sections: [] }, 100)
    ).toEqual({ included: [], omittedComponentTypes: [], usedCharacters: 0 });
  });
});
