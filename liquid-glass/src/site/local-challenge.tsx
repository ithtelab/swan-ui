'use client'

import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Locale } from './i18n'
import swan from '../swan.svg?inline'
import './local-challenge.css'

const copy = {
  zh: {
    title: '人机验证', hint: '输入图中的 5 个字符，不区分大小写。', image: '图片验证码',
    loading: '正在加载…', failed: '图片加载失败，请检查网络后刷新。', expired: '验证码已过期，请刷新。',
    refresh: '换一张', cancel: '取消', confirm: '确认',
  },
  en: {
    title: 'Human verification', hint: 'Enter the 5 characters shown. Uppercase and lowercase both work.', image: 'Verification code image',
    loading: 'Loading…', failed: 'Image unavailable. Check your connection and refresh.', expired: 'Code expired. Refresh the image.',
    refresh: 'Refresh image', cancel: 'Cancel', confirm: 'Confirm',
  },
  ja: {
    title: '画像認証', hint: '画像の5文字を入力してください。大文字と小文字は区別しません。', image: '認証コードの画像',
    loading: '読み込み中…', failed: '接続を確認し、画像を更新してください。', expired: '有効期限が切れました。画像を更新してください。',
    refresh: '画像を更新', cancel: 'キャンセル', confirm: '確認',
  },
  ko: {
    title: '이미지 인증', hint: '이미지에 보이는 5자를 입력하세요. 대소문자는 구분하지 않아요.', image: '인증 코드 이미지',
    loading: '불러오는 중…', failed: '네트워크 연결을 확인하고 이미지를 새로고침하세요.', expired: '코드가 만료되었어요. 이미지를 새로고침하세요.',
    refresh: '이미지 새로고침', cancel: '취소', confirm: '확인',
  },
  tr: {
    title: 'Güvenlik kontrolü', hint: 'Resimdeki 5 karakteri gir. Büyük ve küçük harf fark etmez.', image: 'Doğrulama kodu görseli',
    loading: 'Yükleniyor…', failed: 'Resim yüklenemedi. Bağlantını kontrol edip yenile.', expired: 'Kodun süresi doldu. Resmi yenile.',
    refresh: 'Resmi yenile', cancel: 'İptal', confirm: 'Onayla',
  },
}

type Answer = { ticket: string, randstr: string }
type Challenge = { ticket: string, image: string, deadline: number }

function ChallengeForm({ locale, finish }: { locale: Locale, finish: (answer?: Answer) => void }) {
  const t = copy[locale]
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<'loading' | 'failed' | 'expired' | Challenge>('loading')
  const [value, setValue] = useState('')
  const [selection, select] = useState([0,0])
  const field = useRef<HTMLInputElement>(null)
  const refresh = useRef<HTMLButtonElement>(null)
  const ready = typeof status === 'object'

  useEffect(() => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 12000)
    let expiry: number | undefined
    let disposed = false
    async function load() {
      try {
        const response = await fetch('/api/human-check/challenge', { cache: 'no-store', signal: controller.signal })
        if (!response.ok) throw new Error()
        const { ticket, image, expires } = await response.json()
        if (typeof ticket !== 'string' || !ticket || typeof image !== 'string' || !image.startsWith('data:image/png;base64,') ||
          !Number.isFinite(expires) || expires <= 0) throw new Error()
        const deadline = Date.now() + expires * 1000
        const preview = new Image()
        preview.src = image
        await preview.decode()
        if (disposed) return
        setStatus({ ticket, image, deadline })
        expiry = window.setTimeout(() => setStatus('expired'), deadline - Date.now())
      } catch {
        if (!disposed) setStatus('failed')
      } finally {
        clearTimeout(timeout)
      }
    }
    void load()
    return () => {
      disposed = true
      controller.abort()
      clearTimeout(timeout)
      clearTimeout(expiry)
    }
  }, [attempt])

  useEffect(() => {
    if (ready) field.current?.focus()
    else if (status !== 'loading') refresh.current?.focus()
  }, [status, ready])

  return <form onSubmit={event => {
    event.preventDefault()
    event.stopPropagation()
    if (!ready || value.length !== 5) return
    if (Date.now() >= status.deadline) return setStatus('expired')
    finish({ ticket: status.ticket, randstr: value })
  }}>
    <div>
      <h2><img className="dark:invert" src={swan} width="28" height="28" alt="" />{t.title}
        <button type="button" aria-label={t.cancel} onClick={() => finish()}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="m3 3 10 10M13 3 3 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </h2>
      <p>{t.hint}</p>
    </div>
    <div className="swan-challenge-preview">
      <div role="status">
        {ready ? <img src={status.image} alt={t.image} width="216" height="72" /> : t[status]}
      </div>
      <button ref={refresh} type="button" title={t.refresh} aria-label={t.refresh} disabled={status === 'loading'}
        onClick={() => { setStatus('loading'); setValue(''); select([0,0]); setAttempt(n => n + 1) }}>
        <svg aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
          <path d="M20 10a8 8 0 1 0-1.1 6.1M20 4v6h-6" />
        </svg>
      </button>
    </div>
    <div className="swan-challenge-code">
      {[0,1,2,3,4].map(i => <span key={i} aria-hidden="true"
        data-active={i===Math.min(4,selection[0])?'':undefined}
        data-selected={i>=selection[0] && i<selection[1]?'':undefined}>
        {ready ? value[i]?.toUpperCase() : ''}
      </span>)}
      <input ref={field} aria-label={t.hint} disabled={!ready} value={ready ? value : ''}
        autoComplete="off" autoCorrect="off" spellCheck={false} autoCapitalize="off" enterKeyHint="done"
        onSelect={event => {
          const input = event.currentTarget
          select([input.selectionStart ?? 0, input.selectionEnd ?? 0])
        }}
        onClick={event => {
          const input = event.currentTarget
          if (!event.detail || input.selectionStart !== input.selectionEnd) return
          const bounds = input.getBoundingClientRect()
          const index = Math.min(value.length, Math.max(0, Math.floor(5*(event.clientX-bounds.left)/bounds.width)))
          input.setSelectionRange(index, Math.min(index+1, value.length))
        }}
        onChange={event => {
          const input = event.target
          const next = input.value.replace(/[^a-zA-Z0-9]/g, '').slice(0,5)
          const at = Math.min(input.selectionStart ?? next.length, next.length)
          select([at,at])
          setValue(next)
        }} />
    </div>
    <button type="submit" disabled={!ready || value.length !== 5}>{t.confirm}</button>
  </form>
}

export async function localChallenge(locale: Locale, signal?: AbortSignal): Promise<Answer> {
  const cancelled = new DOMException('Cancelled', 'AbortError')
  if (signal?.aborted) throw cancelled
  const dialog = document.createElement('dialog')
  dialog.className = 'swan-local-challenge'
  dialog.lang = locale
  dialog.setAttribute('aria-label', copy[locale].title)
  // Keep pointer events inside the login dialog's focus trap and outside-press boundary.
  const host = document.querySelector<HTMLElement>('.swan-sign-in') ?? document.body
  host.append(dialog)
  const root = createRoot(dialog)
  let cancel!: () => void
  try {
    return await new Promise<Answer>((resolve, reject) => {
      cancel = () => reject(cancelled)
      dialog.onclose = cancel
      dialog.onkeydown = event => {
        event.stopPropagation()
        if (event.metaKey && event.key === '.') {
          event.preventDefault()
          cancel()
        }
      }
      dialog.onclick = event => { if (event.target === dialog) cancel() }
      signal?.addEventListener('abort', cancel, { once: true })
      dialog.showModal()
      root.render(<ChallengeForm locale={locale} finish={answer => answer ? resolve(answer) : cancel()} />)
    })
  } finally {
    signal?.removeEventListener('abort', cancel)
    dialog.onclose = null
    dialog.close()
    root.unmount()
    dialog.remove()
    if (document.activeElement === document.body && host !== document.body) host.focus({ preventScroll: true })
  }
}
