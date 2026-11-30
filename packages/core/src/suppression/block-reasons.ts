import { type Executor, findBlockedDomainEmails, findSuppressedEmails } from '@mailsink/db'

// Why a recipient is not sent to: on the workspace suppression list, or of a blocked domain
// (#172, D307). Checked when a send goes out: at acceptance for an immediate send, at the due
// time for a scheduled one (D322).

export const SUPPRESSION_REASON = 'on the suppression list'
/** Recipients of a blocked domain (#172, D307), suppressed like a listed address. */
export const BLOCKED_DOMAIN_REASON = 'on the blocked domain list'

export type BlockReason = typeof SUPPRESSION_REASON | typeof BLOCKED_DOMAIN_REASON

/** The reason of each address, or null when it is sent to. */
export async function findBlockReasons(
  tx: Executor,
  workspaceId: string,
  addresses: readonly string[],
): Promise<(email: string) => BlockReason | null> {
  const unique = [...new Set(addresses)]
  if (unique.length === 0) return () => null
  const suppressed = await findSuppressedEmails(tx, workspaceId, unique)
  const domainBlocked = await findBlockedDomainEmails(tx, workspaceId, unique)
  return (email) =>
    suppressed.has(email)
      ? SUPPRESSION_REASON
      : domainBlocked.has(email)
        ? BLOCKED_DOMAIN_REASON
        : null
}
