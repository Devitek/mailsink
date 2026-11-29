import { Trans, useLingui } from '@lingui/react/macro'
import { useForm } from '@tanstack/react-form'
import { useSaveDefaults } from '../settings/queries'
import { SaveState } from '../settings/save-state'
import { SettingsCard } from '../settings/section-header'
import { firstError, TextField } from '../workspaces/form-fields'
import { timezoneSchema } from './timezone-form'

// Time zone of the workspace (D290): Brevo writes the webhook `date` in it (CET/CEST on a
// real account, Europe/Paris by default), and the Brevo read routes count days in it.
export function TimezoneCard({ slug, timezone }: Readonly<{ slug: string; timezone: string }>) {
  const { t } = useLingui()
  const save = useSaveDefaults(slug)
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
          {(field) => (
            <TextField
              label={<Trans>Brevo time zone</Trans>}
              name={field.name}
              value={field.state.value}
              onChange={field.handleChange}
              onBlur={field.handleBlur}
              error={firstError(field.state.meta.errors)}
              description={
                <Trans>
                  The date field of Brevo webhooks and the days of the Brevo read routes use it.
                  Brevo dates its webhooks in CET/CEST.
                </Trans>
              }
              placeholder="Europe/Paris"
              mono
            />
          )}
        </form.Field>
      </SettingsCard>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => <SaveState pending={pending} saved={save.isSuccess} failed={save.isError} />}
      </form.Subscribe>
    </form>
  )
}
