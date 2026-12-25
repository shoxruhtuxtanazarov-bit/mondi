'use client'

import { useState, type FormEvent } from 'react'
import { errorText, type Address } from '@/lib/api'
import { AddressFields, AddressTitle, checkAddress, type AddressDraft, type AddressErrors } from './account'
import { useI18n } from './app'
import type { NewAddress } from './session'

/** Новый адрес или правка старого. Карта тяжёлая, поэтому форма загружается, только когда её открыли. */
export function AddressForm({ value, taken, onSave }: { value: Address | null; taken: string[]; onSave: (next: NewAddress) => Promise<void> }) {
  const { t, lang } = useI18n()
  const [form, setForm] = useState<AddressDraft>(() =>
    value ? { title: value.title, address: value.address, point: { lat: value.lat, lng: value.lng } } : { title: t.mine.addressTitles.find((x) => !taken.includes(x)) ?? '', address: '', point: null },
  )
  const [errors, setErrors] = useState<AddressErrors>({})
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<AddressDraft>) => {
    setForm((f) => ({ ...f, ...patch }))
    setErrors((e) => ({ ...e, ...Object.fromEntries(Object.keys(patch).map((k) => [k, false])) }))
    setFailure('')
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const found = checkAddress(form)
    setErrors(found)
    if (Object.values(found).some(Boolean) || !form.point) return
    setBusy(true)
    try {
      await onSave({ title: form.title.trim(), address: form.address.trim(), lat: form.point.lat, lng: form.point.lng })
    } catch (err) {
      setFailure(errorText(err, lang))
      setBusy(false)
    }
  }
  return (
    <form className="address-form" onSubmit={submit} noValidate>
      <AddressTitle value={form.title} onChange={(title) => set({ title })} error={errors.title} />
      <AddressFields value={form} onChange={set} errors={errors} />
      {failure && (
        <p className="form-error" role="alert">
          {failure}
        </p>
      )}
      <button className="btn btn--primary btn--wide btn--big" disabled={busy}>
        {t.mine.save}
      </button>
    </form>
  )
}
