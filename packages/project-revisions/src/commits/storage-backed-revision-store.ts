import {
  getLanguageFromFilePath,
  parseRevisionSnapshotXml,
  serializeRevisionSnapshotXml,
} from '@repo/generated-artifact-xml';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { readRevisionStorageConfiguration } from '@repo/utils/env/infrastructure/revision-storage';

import { normalizeAndValidateRevisionFiles } from '../files/revision-file-paths';
import { createUnifiedPatchBetweenFileSets } from '../files/unified-diff';
import {
  PostgresRevisionRepository,
  type RevisionRecord,
  type RevisionRepository,
} from '../repository/revision-repository';
import {
  EmptyRevisionError,
  RevisionConflictError,
  RevisionIntegrityError,
  RevisionNotFoundError,
} from '../revision-types';
import { BlobNotFoundError } from '../storage/blob-storage';
import { createBlobStorageFromConfiguration } from '../storage/create-blob-storage';

import {
  describeRevision,
  listChangedPathsBetweenManifests,
  prepareRevisionForCommit,
} from './revision-commit-parts';
import { buildTurnTranscriptKey } from './revision-keys';
import { calculateSha256Hex, revisionManifestSchema } from './revision-manifest';

import type {
  PreparedRevision,
  RevisionSnapshotCodec,
} from '@repo/shared-types/project-revisions/commits/revision-commit-parts';
import type {
  Clock,
  CreatePatch,
  RevisionLocation,
  StorageBackedRevisionStoreDependencies,
} from '@repo/shared-types/project-revisions/commits/storage-backed-revision-store';
import type { NewRevisionValues } from '@repo/shared-types/project-revisions/repository/revision-repository';
import type {
  CommitRevisionInput,
  CommittedRevision,
  RevisionFile,
  RevisionManifest,
  RevisionStore,
} from '@repo/shared-types/project-revisions/revision-types';
import type { BlobStorage } from '@repo/shared-types/project-revisions/storage/blob-storage';

export type { StorageBackedRevisionStoreDependencies } from '@repo/shared-types/project-revisions/commits/storage-backed-revision-store';
/**
 * The revision store: commits an immutable revision of a whole app and loads it
 * back. Blob storage (S3 or local disk) holds the snapshot, manifest and patch;
 * Postgres holds the `revision` row and the project's HEAD pointer.
 * Workers (specs 06, 07) and the backend (spec 11) call it through `RevisionStore`.
 */

const SNAPSHOT_CONTENT_TYPE = 'application/gzip';
const MANIFEST_CONTENT_TYPE = 'application/json';
const PATCH_CONTENT_TYPE = 'text/x-diff; charset=utf-8';
const TRANSCRIPT_CONTENT_TYPE = 'application/xml; charset=utf-8';

const textDecoder = new TextDecoder();
const SNAPSHOT_MISMATCH_DETAIL = 'the stored snapshot does not match its checksum';
const MANIFEST_CORRUPT_DETAIL = 'the stored manifest is not valid manifest JSON';

export class StorageBackedRevisionStore implements RevisionStore {
  private readonly blobStorage: BlobStorage;
  private readonly revisionRepository: RevisionRepository;
  private readonly keyPrefix: string;
  private readonly snapshotCodec: RevisionSnapshotCodec;
  private readonly createPatch: CreatePatch;
  private readonly getLanguage: (path: string) => string;
  private readonly clock: Clock;

  constructor(dependencies: StorageBackedRevisionStoreDependencies) {
    this.blobStorage = dependencies.blobStorage;
    this.revisionRepository = dependencies.revisionRepository;
    this.keyPrefix = dependencies.keyPrefix;
    this.snapshotCodec = dependencies.snapshotCodec ?? {
      serialize: serializeRevisionSnapshotXml,
      parse: parseRevisionSnapshotXml,
    };
    this.createPatch = dependencies.createPatch ?? createUnifiedPatchBetweenFileSets;
    this.getLanguage = dependencies.getLanguage ?? getLanguageFromFilePath;
    this.clock = dependencies.clock ?? { now: () => new Date() };
  }

  async commitRevision(input: CommitRevisionInput): Promise<CommittedRevision> {
    logGenerationPipelineEvent('info', 'revisions.commit.started', {
      projectId: input.projectId,
      turnId: input.turnId,
    });
    // Step 1: clean up and check every file path before anything else happens.
    const files = normalizeAndValidateRevisionFiles(input.files);

    // Step 2: a redelivered turn returns the revision it already made.
    const existing = await this.revisionRepository.findRevisionByTurnId(input.turnId);
    if (existing) return this.describeAlreadyCommittedRevision(existing, input.projectId);

    // Step 3: load the parent's files (an empty app for the first revision).
    const parentFiles = input.parentRevisionId
      ? await this.loadRevisionFiles({
          projectId: input.projectId,
          revisionId: input.parentRevisionId,
        })
      : [];

    // Step 4: work out what changed; an edit that changes nothing is refused.
    const { patchText, changedPaths } = this.computeChangesFromParent(input, parentFiles, files);

    // Step 5: build the snapshot, manifest and row values in memory.
    const prepared = prepareRevisionForCommit({
      commit: input,
      files,
      patchText,
      changedPaths,
      keyPrefix: this.keyPrefix,
      createdAt: this.clock.now(),
      snapshotCodec: this.snapshotCodec,
      getLanguage: this.getLanguage,
    });

    // Step 6: write the blobs first. If we crash after this, the objects are orphans under a
    // fresh id that no row points to, which is harmless. Writing the row first could leave a
    // row pointing at a missing object, which would break every later load.
    await this.writeRevisionBlobsToStorage(prepared);

    // Step 7: one transaction inserts the row and moves HEAD (or reports a concurrent winner).
    const saved = await this.saveRevisionRowAndMoveProjectHead(prepared.values);
    if (saved.status === 'turn_already_committed') {
      return this.describeAlreadyCommittedRevision(saved.revision, input.projectId);
    }

    // Step 8: report the new revision.
    logGenerationPipelineEvent('info', 'revisions.commit.completed', {
      projectId: input.projectId,
      revisionId: saved.revision.id,
      revisionNumber: saved.revision.number,
      fileCount: saved.revision.fileCount,
      changedFiles: prepared.changedPaths.length,
      bytes: saved.revision.bytes,
    });
    return describeRevision(saved.revision, prepared.changedPaths, false);
  }

  async loadRevisionFiles(location: RevisionLocation): Promise<RevisionFile[]> {
    const record = await this.findRevisionOrThrow(location);
    const xml = await this.readAndVerifySnapshotXml(record);
    return this.snapshotCodec
      .parse(xml)
      .files.map((file) => ({ path: file.path, content: file.content }));
  }

  async loadRevisionManifest(location: RevisionLocation): Promise<RevisionManifest> {
    const record = await this.findRevisionOrThrow(location);
    return this.readManifest(record);
  }

  async loadRevisionPatch(location: RevisionLocation): Promise<string | null> {
    const record = await this.findRevisionOrThrow(location);
    if (record.patchKey === null) return null;
    return textDecoder.decode(await this.blobStorage.getObject(record.patchKey));
  }

  async saveTurnTranscriptXml(input: {
    projectId: string;
    threadId: string;
    turnId: string;
    xml: string;
  }): Promise<string> {
    const key = buildTurnTranscriptKey({ prefix: this.keyPrefix, ...input });
    // 'already_exists' is fine: the transcript of a turn is written once and never changes.
    await this.blobStorage.putObjectIfAbsent({
      key,
      body: Buffer.from(input.xml, 'utf8'),
      contentType: TRANSCRIPT_CONTENT_TYPE,
    });
    return key;
  }

  private computeChangesFromParent(
    input: CommitRevisionInput,
    parentFiles: RevisionFile[],
    files: RevisionFile[]
  ): { patchText: string | null; changedPaths: string[] } {
    if (input.parentRevisionId === null) {
      return { patchText: null, changedPaths: files.map((file) => file.path) };
    }
    const { patchText, changedPaths } = this.createPatch({
      baseFiles: parentFiles,
      nextFiles: files,
    });
    if (changedPaths.length === 0) {
      throw new EmptyRevisionError(
        'This change does not modify any file, so no new revision was created.'
      );
    }
    return { patchText, changedPaths };
  }

  /** One upload after another, so a failure stops before the next object is written. */
  private async writeRevisionBlobsToStorage(prepared: PreparedRevision): Promise<void> {
    const { values } = prepared;
    await this.blobStorage.putObjectIfAbsent({
      key: values.snapshotKey,
      body: prepared.gzippedSnapshot,
      contentType: SNAPSHOT_CONTENT_TYPE,
    });
    await this.blobStorage.putObjectIfAbsent({
      key: values.manifestKey,
      body: Buffer.from(JSON.stringify(prepared.manifest, null, 2), 'utf8'),
      contentType: MANIFEST_CONTENT_TYPE,
    });
    if (values.patchKey !== null && prepared.patchText !== null) {
      await this.blobStorage.putObjectIfAbsent({
        key: values.patchKey,
        body: Buffer.from(prepared.patchText, 'utf8'),
        contentType: PATCH_CONTENT_TYPE,
      });
    }
    logGenerationPipelineEvent('info', 'revisions.commit.blobs_written', {
      projectId: values.projectId,
      revisionId: values.id,
      bytes: values.bytes,
    });
  }

  private async saveRevisionRowAndMoveProjectHead(values: NewRevisionValues) {
    try {
      return await this.revisionRepository.insertRevisionAndMoveProjectHead(values);
    } catch (error) {
      if (error instanceof RevisionConflictError) {
        logGenerationPipelineEvent('warn', 'revisions.commit.conflict', {
          projectId: values.projectId,
          revisionId: values.id,
          parentRevisionId: values.parentRevisionId,
        });
      }
      throw error;
    }
  }

  /** Rebuilds the result of an earlier commit from its row and the manifests it left behind. */
  private async describeAlreadyCommittedRevision(
    record: RevisionRecord,
    expectedProjectId: string
  ): Promise<CommittedRevision> {
    if (record.projectId !== expectedProjectId) {
      logGenerationPipelineEvent('warn', 'revisions.commit.turn_in_other_project', {
        projectId: expectedProjectId,
        turnId: record.turnId,
      });
      throw new RevisionConflictError(
        `Turn ${record.turnId} already has a revision in another project, not in project ${expectedProjectId}.`
      );
    }
    logGenerationPipelineEvent('info', 'revisions.commit.already_committed', {
      projectId: record.projectId,
      revisionId: record.id,
      revisionNumber: record.number,
    });
    const manifest = await this.readManifest(record);
    let parentManifest: RevisionManifest | null = null;
    if (record.parentRevisionId !== null) {
      const parentRecord = await this.findRevisionOrThrow({
        projectId: record.projectId,
        revisionId: record.parentRevisionId,
      });
      parentManifest = await this.readManifest(parentRecord);
    }
    return describeRevision(
      record,
      listChangedPathsBetweenManifests(parentManifest, manifest),
      true
    );
  }

  private async findRevisionOrThrow(location: RevisionLocation): Promise<RevisionRecord> {
    const record = await this.revisionRepository.findRevisionInProject(location);
    if (!record) {
      throw new RevisionNotFoundError(
        `Revision ${location.revisionId} was not found in project ${location.projectId}.`
      );
    }
    return record;
  }

  private async readManifest(record: RevisionRecord): Promise<RevisionManifest> {
    const bytes = await this.blobStorage.getObject(record.manifestKey);
    let raw: unknown;
    try {
      raw = JSON.parse(textDecoder.decode(bytes));
    } catch (error) {
      throw this.integrityFailure(record, error, MANIFEST_CORRUPT_DETAIL);
    }
    const parsed = revisionManifestSchema.safeParse(raw);
    if (!parsed.success) {
      throw this.integrityFailure(record, parsed.error, MANIFEST_CORRUPT_DETAIL);
    }
    return parsed.data;
  }

  /**
   * Missing, non-gzip or altered snapshot bytes all mean the row's promise is broken.
   * Any other storage failure (outage, access denied) is not an integrity problem and is
   * rethrown unchanged so callers can retry it.
   */
  private async readAndVerifySnapshotXml(record: RevisionRecord): Promise<string> {
    let gzipped: Uint8Array;
    try {
      gzipped = await this.blobStorage.getObject(record.snapshotKey);
    } catch (error) {
      if (error instanceof BlobNotFoundError) throw this.integrityFailure(record, error);
      throw error;
    }
    let xml: string;
    try {
      xml = textDecoder.decode(Bun.gunzipSync(new Uint8Array(gzipped)));
    } catch (error) {
      throw this.integrityFailure(record, error);
    }
    if (calculateSha256Hex(xml) !== record.sha256) {
      throw this.integrityFailure(record);
    }
    return xml;
  }

  private integrityFailure(
    record: RevisionRecord,
    cause?: unknown,
    detail: string = SNAPSHOT_MISMATCH_DETAIL
  ): RevisionIntegrityError {
    logGenerationPipelineEvent('error', 'revisions.load.integrity_failed', {
      projectId: record.projectId,
      revisionId: record.id,
    });
    const error = new RevisionIntegrityError(
      `Revision ${record.id} failed its integrity check: ${detail}.`
    );
    // RevisionIntegrityError (spec 00) takes only a message, so the cause is set after construction.
    if (cause !== undefined) error.cause = cause;
    return error;
  }
}

export function createRevisionStoreFromEnvironment(): RevisionStore {
  const configuration = readRevisionStorageConfiguration();
  return new StorageBackedRevisionStore({
    blobStorage: createBlobStorageFromConfiguration(configuration),
    revisionRepository: new PostgresRevisionRepository(),
    keyPrefix: configuration.s3Prefix,
  });
}
