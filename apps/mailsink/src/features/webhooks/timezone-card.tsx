import { Trans, useLingui } from '@lingui/react/macro'
import { Combobox, Field, FieldDescription, FieldError, FieldLabel } from '@mailsink/ui'
import { useForm } from '@tanstack/react-form'
import { useMemo } from 'react'
import { useSaveDefaults } from '../settings/queries'
import { SaveState } from '../settings/save-state'
import { SettingsCard } from '../settings/section-header'
import { firstError } from '../workspaces/form-fields'
import { timeZoneOptions, timezoneSchema } from './timezone-form'

// Time zone of the workspace (D290): Brevo writes the webhook `date` in it (CET/CEST on a
// real account, Europe/Paris by default), and the Brevo read routes count days in it. A
// searchable list of the IANA zones.
export function TimezoneCard({ slug, timezone }: Readonly<{ slug: string; timezone: string }>) {
  const { t } = useLingui()
  const save = useSaveDefaults(slug)
  const options = useMemo(() => timeZoneOptions(timezone), [timezone])
  const schema = timezoneSchema(t`An IANA time zone, such as Europe/Paris or UTC.`)
  const form = useForm({
    defaultValues: { timezone },
    validators: { onChange: schema, onSubmit: schema },
    onSubmit: ({ value }) => save.mutateAsync({ timezone: value.timezone.trim() }),
  })
  return (
    <form
      noValidate
      className="mt-[31px]"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <SettingsCard>
        <form.Field name="timezone">
          {(field) => {
            const error = firstError(field.state.meta.errors)
            return (
              <Field invalid={error !== undefined} className="gap-2">
                <FieldLabel className="text-xs text-ms-text-muted">
                  <Trans>Brevo time zone</Trans>
                </FieldLabel>
                <Combobox
                  name={field.name}
                  options={options}
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                  placeholder={t`Search a time zone`}
                  empty={<Trans>No time zone matches.</Trans>}
                  mono
                />
                <FieldDescription>
                  <Trans>
                    The date field of Brevo webhooks and the days of the Brevo read routes use it.
                    Brevo dates its webhooks in CET/CEST.
                  </Trans>
                </FieldDescription>
                {error && <FieldError match>{error}</FieldError>}
              </Field>
            )
          }}
        </form.Field>
      </SettingsCard>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => <SaveState pending={pending} saved={save.isSuccess} failed={save.isError} />}
      </form.Subscribe>
    </form>
  )
}
