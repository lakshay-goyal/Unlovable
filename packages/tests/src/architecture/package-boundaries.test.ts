import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';
import ts from 'typescript';

import { repositoryRoot } from '../support/paths';

const ignoredDirectories = new Set([
  'node_modules',
  'dist',
  'build',
  '.next',
  '.expo',
  '.turbo',
  '.git',
]);

function sourceFiles(directory: string): string[] {
  return readdirSync(path.join(repositoryRoot, directory), { withFileTypes: true }).flatMap(
    (entry) => {
      const relativePath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        return ignoredDirectories.has(entry.name) ? [] : sourceFiles(relativePath);
      }
      return /\.[cm]?[jt]sx?$/.test(entry.name) ? [relativePath] : [];
    }
  );
}

const files = [...sourceFiles('apps'), ...sourceFiles('packages')];

function parse(file: string) {
  return ts.createSourceFile(
    file,
    readFileSync(path.join(repositoryRoot, file), 'utf8'),
    ts.ScriptTarget.Latest,
    true
  );
}

describe('workspace package boundaries', () => {
  test('workspace names match their folders and document their responsibility', () => {
    for (const group of ['apps', 'packages']) {
      for (const directory of readdirSync(path.join(repositoryRoot, group), {
        withFileTypes: true,
      })) {
        if (!directory.isDirectory() || ignoredDirectories.has(directory.name)) continue;
        const workspacePath = path.join(repositoryRoot, group, directory.name);
        const manifestPath = path.join(workspacePath, 'package.json');
        if (!existsSync(manifestPath)) continue;
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
          name: string;
          description?: string;
        };
        const expectedName = group === 'packages' ? `@repo/${directory.name}` : directory.name;
        expect(manifest.name).toBe(expectedName);
        expect(directory.name).toMatch(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
        expect(manifest.description?.trim().length ?? 0).toBeGreaterThan(0);
        expect(existsSync(path.join(workspacePath, 'README.md'))).toBe(true);
      }
    }
  });

  test('all unit, integration, review, property, and regression tests live in @repo/tests', () => {
    const misplaced = files.filter(
      (file) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) && !file.startsWith('packages/tests/')
    );
    expect(misplaced).toEqual([]);
  });

  test('Zod runtime imports belong to validation schemas, utils env, or tests', () => {
    const misplaced: string[] = [];
    for (const file of files) {
      if (
        file.startsWith('packages/validation-schemas/') ||
        file.startsWith('packages/utils/src/env/') ||
        file.startsWith('packages/tests/')
      )
        continue;
      const text = readFileSync(path.join(repositoryRoot, file), 'utf8');
      if (!/\bfrom\s*['"]zod(?:\/|['"])/.test(text)) continue;
      for (const statement of parse(file).statements) {
        if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
          continue;
        if (!/^zod(?:\/|$)/.test(statement.moduleSpecifier.text)) continue;
        if (!statement.importClause?.isTypeOnly) misplaced.push(file);
      }
    }
    expect(misplaced).toEqual([]);
  });

  test('shared types, validation, and utils never import app implementations', () => {
    const misplaced: string[] = [];
    for (const file of files) {
      if (
        !file.startsWith('packages/shared-types/') &&
        !file.startsWith('packages/validation-schemas/') &&
        !file.startsWith('packages/utils/')
      )
        continue;
      const source = parse(file);
      for (const statement of source.statements) {
        if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
        const specifier = statement.moduleSpecifier;
        if (!specifier || !ts.isStringLiteral(specifier)) continue;
        if (
          /^(backend|code-generation-worker|code-generation-events-gateway|plan-generation-worker|plan-events-gateway|web|mobile)(\/|$)/.test(
            specifier.text
          ) ||
          specifier.text.includes('/apps/')
        ) {
          misplaced.push(`${file}: ${specifier.text}`);
        }
      }
    }
    expect(misplaced).toEqual([]);
  });
});
