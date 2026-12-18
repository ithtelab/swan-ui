import type { Locale } from './i18n'
import { localChallenge } from './local-challenge'

type Proof = { ticket: string; randstr: string }
type TencentResult = Partial<Proof> & { ret: number; errorCode?: number }
type Captcha = { show(): void; destroy(): void }
type CaptchaConstructor = new (
  target: HTMLElement, appId: string, done: (result: TencentResult) => void,
  options: { type: 'embed'; userLanguage: string; enableDarkMode: boolean },
) => Captcha

export const verificationFailed = {
  zh: '真人验证未通过，请重试。',
  en: 'Human verification failed. Please try again.',
  ja: '本人確認が完了しませんでした。もう一度お試しください。',
  ko: '사람인지 확인하지 못했습니다. 다시 시도해 주세요.',
  tr: 'İnsan doğrulaması tamamlanamadı. Lütfen tekrar deneyin.',
}
const title = { zh:'真人验证', en:'Human verification', ja:'人間であることの確認', ko:'사람인지 확인', tr:'İnsan doğrulaması' }
const cancel = { zh:'取消', en:'Cancel', ja:'キャンセル', ko:'취소', tr:'İptal' }
export class HumanCheckError extends Error {}

let sdk: Promise<CaptchaConstructor> | undefined
function loadTencent() {
  if (sdk) return sdk
  sdk = new Promise<CaptchaConstructor>((resolve, reject) => {
    const script = document.createElement('script')
    const timer = setTimeout(failed, 12000)
    function failed() {
      clearTimeout(timer)
      script.remove()
      reject(new Error())
    }
    // Tencent CAPTCHA 2.0 requires the live script. Never load a URL from configuration.
    script.src = 'https://turing.captcha.qcloud.com/TJCaptcha.js'
    script.async = true
    script.referrerPolicy = 'no-referrer'
    script.onerror = failed
    script.onload = () => {
      clearTimeout(timer)
      const Captcha = (window as Window & { TencentCaptcha?: CaptchaConstructor }).TencentCaptcha
      if (typeof Captcha === 'function') resolve(Captcha)
      else failed()
    }
    document.head.append(script)
  }).catch(error => {
    sdk = undefined
    throw error
  })
  return sdk
}

async function tencentChallenge(appId: string, locale: Locale, signal: AbortSignal) {
  const TencentCaptcha = await loadTencent()
  signal.throwIfAborted()
  // Keep the embedded challenge inside the existing sign-in dialog's focus trap.
  const dialog = document.createElement('dialog')
  dialog.setAttribute('aria-label', title[locale])
  dialog.className = 'm-auto rounded-2xl border border-border bg-surface text-foreground shadow-xl'
  const target = document.createElement('div')
  target.style.cssText = 'min-width:300px;min-height:230px'
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = cancel[locale]
  button.className = 'w-full py-3 text-center'
  dialog.append(target, button)
  const parent = document.querySelector('.swan-sign-in') ?? document.body
  parent.append(dialog)
  let captcha: Captcha | undefined
  let timeout: ReturnType<typeof setTimeout> | undefined
  const stop = () => dialog.close()
  try {
    return await new Promise<TencentResult>((resolve, reject) => {
      dialog.onclose = () => reject(new Error())
      dialog.onkeydown = event => event.stopPropagation()
      button.onclick = stop
      dialog.showModal()
      signal.addEventListener('abort', stop, { once:true })
      timeout = setTimeout(stop, 180000)
      captcha = new TencentCaptcha(target, appId, result => {
        // SDK fallback tickets can also have ret=0. They are never proof of a solved challenge.
        if (!dialog.open || result?.ret !== 0 || result.errorCode) reject(new Error())
        else resolve(result)
      }, { type:'embed', userLanguage:locale === 'zh' ? 'zh-cn' : locale, enableDarkMode:true })
      captcha.show()
    })
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', stop)
    dialog.close()
    dialog.remove()
    captcha?.destroy()
  }
}

type VerificationAction = 'login' | 'signup-mail' | 'admin' | 'reset' | 'cancel'

// Keep work bounded and asynchronous so the UI can repaint and cancel it.
async function silentChallenge(action: VerificationAction, parent: AbortSignal): Promise<Proof> {
  const signal = AbortSignal.any([parent, AbortSignal.timeout(10000)])
  const response = await fetch('/api/human-check/challenge?action=' + action, {
    signal, cache:'no-store', mode:'same-origin', redirect:'error', referrerPolicy:'no-referrer',
  })
  if (!response.ok) throw new Error()
  const {ticket} = await response.json()
  if (typeof ticket !== 'string' || !/^[a-zA-Z0-9_-]{32}$/.test(ticket)) throw new Error()
  const encoder = new TextEncoder()
  for (let offset = 0; offset < 65536; offset += 32) {
    signal.throwIfAborted()
    const batch = await Promise.all(Array.from({length:32}, (_, index) =>
      crypto.subtle.digest('SHA-256', encoder.encode(ticket + ':' + (offset + index)))))
    const match = batch.findIndex(buffer => new DataView(buffer).getUint16(0) < 16)
    if (match >= 0) return {ticket, randstr:String(offset + match)}
  }
  throw new Error()
}

export async function humanCheck(locale: Locale, signal: AbortSignal, action: VerificationAction = 'login'): Promise<Proof | undefined> {
  try {
    const response = await fetch('/api/human-check', {
      method:'GET', mode:'same-origin', credentials:'same-origin', redirect:'error', cache:'no-store',
      referrerPolicy:'no-referrer', signal:AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    })
    if (!response.ok) throw new Error()
    const config = await response.json()
    signal.throwIfAborted()
    if (config?.provider === 'none') return
    let proof: Partial<Proof>
    if (config?.provider === 'silent') proof = await silentChallenge(action, signal)
    else if (config?.provider === 'local') proof = await localChallenge(locale, signal)
    else if (config?.provider === 'tencent' && typeof config.appId === 'string' && /^\d+$/.test(config.appId)) {
      proof = await tencentChallenge(config.appId, locale, signal)
    } else throw new Error()
    signal.throwIfAborted()
    const { ticket, randstr } = proof
    if (typeof ticket !== 'string' || !ticket.trim() || ticket.startsWith('trerror_') ||
      typeof randstr !== 'string' || !randstr.trim()) throw new Error()
    return { ticket, randstr }
  } catch {
    signal.throwIfAborted()
    throw new HumanCheckError(verificationFailed[locale])
  }
}
