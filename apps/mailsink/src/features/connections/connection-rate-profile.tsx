import { Trans, useLingui } from '@lingui/react/macro'
import { Select } from '@mailsink/ui'
import { useId } from 'react'
import type { ConnectionRow } from '../../server-fns/connections-types'
import { useConnectionMutations } from './queries'
import {
  choiceOf,
  PROFILE_CHOICES,
  type ProfileChoice,
  profilePatch,
  scaleOptions,
} from './rate-profile'

// « Brevo rate limits » of a brevo connection (#173, D331): off (unlimited, D90) or Brevo's
// documented limits per route for a tier, saved on change; the time scale shortens every
// window so a test reaches and leaves a limit quickly.
export function ConnectionRateProfile({
  slug,
  connection,
}: Readonly<{ slug: string; connection: ConnectionRow }>) {
  const { t } = useLingui()
  const { update } = useConnectionMutations(slug)
  const labelId = useId()
  const profile = connection.rateLimitProfile
  const labels: Record<ProfileChoice, string> = {
    off: t`Off (unlimited)`,
    general: t`General (every plan)`,
    advanced: t`Advanced (Professional, Enterprise)`,
    extended: t`Extended (Enterprise)`,
  }
  const save = (rateLimitProfile: ReturnType<typeof profilePatch>) =>
    update.mutate({ id: connection.id, patch: { rateLimitProfile } })

  return (
    <section aria-labelledby={labelId} className="flex flex-col gap-2">
      <h3 id={labelId} className="text-xs text-ms-text-muted">
        <Trans>Brevo rate limits</Trans>
      </h3>
      <div className="flex flex-wrap items-center gap-2.5">
        <Select
          aria-label={t`Brevo rate limit tier`}
          options={PROFILE_CHOICES.map((value) => ({ value, label: labels[value] }))}
          value={choiceOf(profile)}
          disabled={update.isPending}
          onValueChange={(choice) => save(profilePatch(choice, profile))}
        />
        {profile && (
          <Select
            aria-label={t`Time scale`}
            prefix={<Trans>Time scale</Trans>}
            options={scaleOptions(profile).map((scale) => ({
              value: String(scale),
              label: scale === 1 ? t`real time` : `×${scale}`,
            }))}
            value={String(profile.timeScale)}
            disabled={update.isPending}
            onValueChange={(scale) => save({ ...profile, timeScale: Number(scale) })}
          />
        )}
      </div>
      <p className="text-xs text-ms-text-faint">
        {profile ? (
          <Trans>
            Brevo's documented limits per route: 429 past them, x-sib-ratelimit-* headers on every
            answer. A time scale of ×3600 turns a per hour limit into a per second one.
          </Trans>
        ) : (
          <Trans>Off: no limit unless one is set on the connection or the workspace.</Trans>
        )}
      </p>
    </section>
  )
}
