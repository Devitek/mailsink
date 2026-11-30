export {
  type CreateDbOptions,
  createDb,
  type Database,
  type DbHandle,
  type Driver,
  type Executor,
  type Schema,
} from './client'
export { type IdPrefix, newId } from './ids'
export { MIGRATIONS_FOLDER, type MigrateOptions, migrate } from './migrate'
// Repositories are re-exported by name: a name clash between two of them fails the build
// instead of `export *` silently dropping both.
export {
  type ActiveApiKey,
  type ApiKey,
  activeKeyPrefixes,
  activeWorkspaceKeyPrefix,
  findActiveApiKeyByHash,
  insertApiKeys,
  type NewApiKey,
  revokeWorkspaceKeys,
} from './repositories/api-keys'
export {
  getBlobData,
  putBlob,
  type StoredBlob,
} from './repositories/blobs'
export {
  addBlockedDomain,
  type BlockedDomain,
  deleteAllBlockedDomains,
  deleteBlockedDomain,
  findBlockedDomainEmails,
  listBlockedDomains,
} from './repositories/blocked-domains'
export {
  type ConnectionEventFact,
  type ConnectionEventFilter,
  type ConnectionEventRow,
  type ConnectionEventScope,
  listConnectionEventFacts,
  listConnectionEvents,
} from './repositories/brevo-events'
export {
  type ConnectionCopyContent,
  type ConnectionLogFilter,
  deleteConnectionLogs,
  findConnectionCopy,
} from './repositories/brevo-log'
export {
  type ConnectionCopyFilter,
  type ConnectionCopyRow,
  listConnectionCopies,
  listSuppressionPage,
  type OffsetPage,
  type SuppressionPageFilter,
  type SuppressionPageRow,
} from './repositories/brevo-read'
export { countBrevoTestSends } from './repositories/brevo-test-sends'
export {
  type Connection,
  insertConnections,
  listConnections,
  type NewConnection,
} from './repositories/connections'
export {
  type ConnectionPatch,
  deleteConnection,
  findConnection,
  revokeConnectionKeys,
  updateConnection,
} from './repositories/connections-write'
export {
  findWorkspaceMessagesByIds,
  listMessageStreamEvents,
  listWorkspaceEventsAfter,
  type StreamEventRow,
} from './repositories/events-stream'
export {
  findIdempotencyRecord,
  type IdempotencyRecord,
  insertIdempotencyRecord,
} from './repositories/idempotency'
export {
  type ClaimOptions,
  claimJobs,
  completeJob,
  countFailedJobs,
  enqueueJobs,
  FAILED_JOB_RUN_AT,
  failJob,
  type Job,
  type NewJob,
  type RetryOptions,
  releaseJobs,
  retryJob,
} from './repositories/jobs'
export {
  type ApiLog,
  type ApiLogDialect,
  type ApiLogFilters,
  findApiLog,
  insertApiLog,
  listApiLogs,
  type NewApiLog,
} from './repositories/logs-api'
export type { LogPage, LogTimeRange } from './repositories/logs-query'
export {
  findSmtpSession,
  insertSmtpSession,
  listSmtpSessions,
  type NewSmtpSession,
  type SmtpSession,
  type SmtpSessionFilters,
  type SmtpSessionOutcome,
} from './repositories/logs-smtp'
export { findEngagedRecipients } from './repositories/messages-engagement'
export {
  countMessageFacets,
  countWorkspaceLogs,
  listMessageExcerpts,
  type MessageExcerpt,
  type MessageFacetCounts,
  PREVIEW_SOURCE_CHARS,
} from './repositories/messages-inbox'
export {
  type MessagePurge,
  purgeMessages,
} from './repositories/messages-purge'
export {
  type AttachmentRow,
  type DeliveryStatusValue,
  findAttachmentContent,
  findRawMessage,
  findWorkspaceMessage,
  listAttachments,
  listMessageEvents,
  listRecipients,
  type MessageEventRow,
  type MessageListRow,
  type MessageRow,
  type MessageSearch,
  type RecipientRow,
  searchMessages,
} from './repositories/messages-read'
export {
  deletePendingSimulationJobs,
  listScheduledMessages,
  type ScheduledLookup,
  type ScheduledMessageRow,
  setMessageSchedule,
} from './repositories/messages-schedule'
export {
  insertMessageEvents,
  listRecipientsForSimulation,
  lockMessage,
  type NewMessageEventRow,
  type SimulatedMessage,
  type SimulatedRecipient,
  setMessageSimulation,
  setMessageStatus,
  setRecipientsStatus,
} from './repositories/messages-status'
export {
  findSuppressedEmails,
  insertMessageGraph,
  type MessageGraph,
  type NewAttachment,
  type NewMessage,
  type NewMessageEvent,
  type NewMessageRecipient,
} from './repositories/messages-write'
export {
  closeExpiredOverrides,
  closeOverride,
  findActiveOverrides,
  findSettingsLayers,
  insertOverride,
  type NewOverride,
  type Override,
  type StoredSettingsLayers,
} from './repositories/overrides'
export {
  deleteExpiredIdempotencyKeys,
  deleteOrphanBlobs,
  enforceMaxMessages,
  purgeExpiredLogs,
  purgeExpiredMessages,
  purgeFailedJobs,
} from './repositories/retention'
export { purgeExpiredWebhookDeliveries } from './repositories/retention-webhooks'
export {
  addSuppressions,
  countSuppressions,
  deleteHardBounces,
  deleteSuppressions,
  type HardBounceFilter,
  type ListedSuppression,
  type ListSuppressionsOptions,
  listSuppressions,
  type NewSuppression,
  type Suppression,
} from './repositories/suppressions'
export {
  deleteTemplate,
  findTemplateByCustomId,
  findTemplateByExternalId,
  insertTemplates,
  listTemplatePage,
  listTemplates,
  maxTemplateExternalId,
  type NewTemplate,
  type Template,
  type TemplateChanges,
  type TemplateOffsetPage,
  updateTemplate,
} from './repositories/templates'
export {
  deleteTestContact,
  findTestContact,
  findTestContacts,
  insertTestContacts,
  listTestContacts,
  type NewTestContact,
  type TestContact,
  updateTestContact,
} from './repositories/test-contacts'
export {
  deleteWebhookEndpoint,
  findConnectionKind,
  findWebhookEndpoint,
  hasEnabledWebhookEndpoints,
  insertWebhookEndpoint,
  listEndpointsInScope,
  listWebhookEndpoints,
  type NewWebhookEndpoint,
  updateWebhookEndpoint,
  type WebhookEndpoint,
  type WebhookEndpointUpdate,
} from './repositories/webhooks'
export {
  type BatchWindow,
  closeBatchWindow,
  findBatchEndpoint,
  insertBatchAttempts,
  joinBatchWindow,
  listBatchDeliveries,
  moveToBatch,
  updateBatchDeliveries,
} from './repositories/webhooks-batches'
export {
  countBrevoAccountEndpoints,
  findBrevoAccountEndpoint,
  listBrevoAccountEndpoints,
} from './repositories/webhooks-brevo'
export {
  findWebhookMessage,
  findWebhookWorkspace,
  type WebhookMessageRow,
  type WebhookWorkspaceRow,
} from './repositories/webhooks-context'
export {
  countWebhookDeliveries,
  type DeliveryFilters,
  findDeliveryWithEndpoint,
  findWebhookAttempt,
  findWebhookDelivery,
  insertWebhookAttempt,
  insertWebhookDeliveries,
  type ListDeliveriesOptions,
  listWebhookAttempts,
  listWebhookDeliveries,
  type NewWebhookAttempt,
  type NewWebhookDelivery,
  updateWebhookDelivery,
  type WebhookAttempt,
  type WebhookDelivery,
} from './repositories/webhooks-deliveries'
export {
  findWebhookDeliveryFacts,
  type WebhookDeliveryFacts,
} from './repositories/webhooks-delivery-facts'
export {
  disableWebhookEndpoint,
  type EndpointFailureClock,
  findEndpointFailureClock,
  pauseWebhookEndpoint,
} from './repositories/webhooks-endpoint-health'
export {
  deleteExpiredWorkspaces,
  touchWorkspaceActivity,
} from './repositories/workspace-activity'
export {
  countMessagesByConnection,
  countMessagesByWorkspace,
} from './repositories/workspace-message-counts'
export {
  countEphemeralWorkspaces,
  deleteWorkspace,
  findWorkspaceByRef,
  insertWorkspace,
  type ListWorkspacesOptions,
  listWorkspaces,
  type NewWorkspace,
  type Workspace,
} from './repositories/workspaces'
export { updateWorkspace, type WorkspacePatch } from './repositories/workspaces-write'
export * as schema from './schema'
export * from './schema'
export { type DatabaseTarget, DEFAULT_DATABASE_URL, parseDatabaseUrl } from './url'
