'use client'

import { fullPhone } from '@/lib/format'
import { useI18n } from './app'
import { Field } from './fields'
import { MapPicker, type Point } from './MapPicker'
import { login, logout, type Session } from './session'
import { Icon } from './ui'

/** Кто заказывает. Имя и телефон берём из профиля, вводить их в форме не нужно. */
export function Contact({ session }: { session: Session | null }) {
  const { t } = useI18n()
  if (!session)
    return (
      <div className="who who--guest">
        <p>{t.verify.guest}</p>
        <button type="button" className="btn btn--quiet" onClick={() => void login()}>
          <Icon name="user" size={18} />
          {t.verify.enter}
        </button>
      </div>
    )
  return (
    <div className="who">
      <span className="who__face" aria-hidden="true">
        {session.name ? session.name.trim()[0].toUpperCase() : <Icon name="user" size={22} />}
      </span>
      <span>
        <b>{session.name || t.verify.nameTitle}</b>
        <small>{fullPhone(session.phone)}</small>
      </span>
      <button type="button" className="link-btn" onClick={() => void logout().then(() => login())}>
        {t.verify.otherPhone}
      </button>
    </div>
  )
}

/* ---------- адрес ---------- */

export type AddressDraft = { title: string; address: string; point: Point | null }
export type AddressErrors = { title?: boolean; address?: boolean; point?: boolean }
export const checkAddress = (a: AddressDraft): Required<AddressErrors> => ({ title: a.title.trim().length < 1, address: a.address.trim().length < 5, point: !a.point })

/** Точка на карте и адрес словами. */
export function AddressFields({ value, onChange, errors }: { value: AddressDraft; onChange: (patch: Partial<AddressDraft>) => void; errors: AddressErrors }) {
  const { t } = useI18n()
  return (
    <>
      <MapPicker value={value.point} onChange={(point) => onChange({ point })} error={errors.point && t.map.required} />
      <Field label={t.order.address} error={errors.address && t.order.errors.address}>
        <textarea className="input" rows={2} autoComplete="street-address" placeholder={t.order.addressPh} value={value.address} maxLength={500} onChange={(e) => onChange({ address: e.target.value })} />
      </Field>
    </>
  )
}

/** Название адреса: «Дом», «Работа» одним нажатием или своё. */
export function AddressTitle({ value, onChange, error }: { value: string; onChange: (title: string) => void; error?: boolean }) {
  const { t } = useI18n()
  return (
    <div className="address-title">
      <Field label={t.mine.addressTitle} error={error && t.mine.addressTitleError}>
        <input className="input" type="text" placeholder={t.mine.addressTitlePh} value={value} maxLength={50} onChange={(e) => onChange(e.target.value)} />
      </Field>
      <div className="chips">
        {t.mine.addressTitles.map((title) => (
          <button key={title} type="button" className={`chip ${value === title ? 'is-active' : ''}`} aria-pressed={value === title} onClick={() => onChange(title)}>
            {title}
          </button>
        ))}
      </div>
    </div>
  )
}
