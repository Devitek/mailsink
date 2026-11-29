import { Trans, useLingui } from '@lingui/react/macro'
import type { TestContactView } from '@mailsink/contracts'
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@mailsink/ui'
import { type ReactElement, type ReactNode, useState } from 'react'
import { TextareaField } from '../templates/textarea-field'
import { TextField } from '../workspaces/form-fields'
import { type ContactValues, contactDefaults, contactValues, parseContact } from './contact-form'
import { useTestContactMutations } from './queries'

type ContactEditorProps = {
  slug: string
  /** The contact to edit; absent: a new one. */
  contact?: TestContactView
  trigger: ReactElement
  triggerLabel: ReactNode
}

// Test contact editor (#171): the address (fixed once created) and its attributes as JSON.
export function ContactEditor({ slug, contact, trigger, triggerLabel }: ContactEditorProps) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger}>{triggerLabel}</DialogTrigger>
      <DialogContent className="w-[min(560px,calc(100vw-24px))]">
        <DialogHeader>
          <DialogTitle>
            {contact ? <Trans>Edit {contact.email}</Trans> : <Trans>New test contact</Trans>}
          </DialogTitle>
          <DialogDescription>
            <Trans>
              Each attribute is read by the Brevo template language as contact.NAME when this
              address is the first recipient.
            </Trans>
          </DialogDescription>
        </DialogHeader>
        {open && <ContactForm slug={slug} contact={contact} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function ContactForm({
  slug,
  contact,
  onDone,
}: Readonly<{ slug: string; contact?: TestContactView; onDone: () => void }>) {
  const { t } = useLingui()
  const { create, update } = useTestContactMutations(slug)
  const [values, setValues] = useState<ContactValues>(
    contact ? contactValues(contact) : contactDefaults(),
  )
  const [errors, setErrors] = useState<Partial<Record<keyof ContactValues | 'form', string>>>({})
  const set = (name: keyof ContactValues) => (value: string) =>
    setValues((current) => ({ ...current, [name]: value }))

  const submit = async () => {
    const parsed = parseContact(values, {
      email: t`An address such as jane@example.test.`,
      json: t`Attributes must be valid JSON.`,
      attributes: t`A JSON object whose names use letters, digits and "_" (EMAIL excepted).`,
    })
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    try {
      const saved = contact
        ? await update.mutateAsync({ email: contact.email, attributes: parsed.attributes })
        : await create.mutateAsync({ email: parsed.email, attributes: parsed.attributes })
      if (saved.ok) return onDone()
      const conflict = saved.issues.some((i) => i.code === 'conflict')
      setErrors(
        conflict
          ? { email: t`This address is already a test contact.` }
          : { form: saved.issues[0]?.message },
      )
    } catch {
      setErrors({ form: t`The contact could not be saved. Try again.` })
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <DialogBody className="flex flex-col gap-[18px]">
        {contact ? (
          <p className="font-mono text-sm">{contact.email}</p>
        ) : (
          <TextField
            label={<Trans>Email</Trans>}
            name="email"
            value={values.email}
            onChange={set('email')}
            error={errors.email}
            mono
          />
        )}
        <TextareaField
          label={<Trans>Attributes (JSON)</Trans>}
          name="attributes"
          value={values.attributes}
          onChange={set('attributes')}
          error={errors.attributes}
          rows={8}
        />
        {errors.form && (
          <p role="alert" className="text-sm text-ms-danger">
            {errors.form}
          </p>
        )}
      </DialogBody>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>
          <Trans>Cancel</Trans>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={create.isPending || update.isPending}>
          {contact ? <Trans>Save</Trans> : <Trans>Add the contact</Trans>}
        </Button>
      </DialogFooter>
    </form>
  )
}
