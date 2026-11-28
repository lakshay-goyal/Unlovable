import { relations } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').default(false).notNull(),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
});

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', {
    withTimezone: true,
  }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {
    withTimezone: true,
  }),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const jwks = pgTable('jwks', {
  id: text('id').primaryKey(),
  publicKey: text('public_key').notNull(),
  privateKey: text('private_key').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
});

export const promptPlan = pgTable(
  'prompt_plan',
  {
    id: text('id').primaryKey(),
    jobId: text('job_id'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    prompt: text('prompt').notNull(),
    techStack: text('tech_stack').notNull(),
    mode: text('mode').notNull(),
    status: text('status').default('saved').notNull(),
    workerId: text('worker_id'),
    queryValidation: jsonb('query_validation'),
    queryMeaning: jsonb('query_meaning'),
    generatedPlan: jsonb('generated_plan'),
    errorMessage: text('error_message'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('prompt_plan_user_created_idx').on(table.userId, table.createdAt.desc())]
);

export const codeGeneration = pgTable(
  'code_generation',
  {
    id: text('id').primaryKey(),
    jobId: text('job_id'),
    planId: text('plan_id')
      .notNull()
      .references(() => promptPlan.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    status: text('status').default('queued').notNull(),
    workerId: text('worker_id'),
    artifactXml: text('artifact_xml'),
    artifactS3Key: text('artifact_s3_key'),
    projectId: text('project_id'), // no FK: projects.ts imports auth.ts (avoid a module cycle)
    turnId: text('turn_id'),
    files: jsonb('files'),
    actions: jsonb('actions'),
    sandboxStatus: text('sandbox_status'),
    sandboxId: text('sandbox_id'),
    sandboxTemplate: text('sandbox_template'),
    sandboxPreviewUrl: text('sandbox_preview_url'),
    sandboxPort: integer('sandbox_port'),
    sandboxErrorMessage: text('sandbox_error_message'),
    errorMessage: text('error_message'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    sandboxStartedAt: timestamp('sandbox_started_at', { withTimezone: true }),
    sandboxReadyAt: timestamp('sandbox_ready_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('code_generation_user_created_idx').on(table.userId, table.createdAt.desc()),
    index('code_generation_plan_idx').on(table.planId),
    index('code_generation_project_idx').on(table.projectId),
  ]
);

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  promptPlans: many(promptPlan),
  codeGenerations: many(codeGeneration),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

export const promptPlanRelations = relations(promptPlan, ({ one, many }) => ({
  user: one(user, {
    fields: [promptPlan.userId],
    references: [user.id],
  }),
  codeGenerations: many(codeGeneration),
}));

export const codeGenerationRelations = relations(codeGeneration, ({ one }) => ({
  user: one(user, {
    fields: [codeGeneration.userId],
    references: [user.id],
  }),
  plan: one(promptPlan, {
    fields: [codeGeneration.planId],
    references: [promptPlan.id],
  }),
}));
