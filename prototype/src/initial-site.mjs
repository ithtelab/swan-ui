// A direct link can begin rendering the sandbox while the application hydrates.
// Only a validated public ID enters a URL. Titles are always plain text.
const placeholder = '<div id="swan-first-site"></div>'

function startFrame() {
  const host = document.getElementById('swan-first-site')
  if (!host || !host.moveBefore) return host?.replaceChildren()
  const frame = host.querySelector('iframe')
  // Match useViewport's single-scene sizing to avoid switching breakpoints
  // when React adopts the iframe. Flowing pages are measured by the host.
  const width = frame.parentElement.clientWidth, height = frame.parentElement.clientHeight
  if (width && height) {
    const scale = Math.min(1, width / (width < 610 ? 390 : 1280), height / (width < 610 ? 735 : 780))
    const canvas = Math.floor(Math.min(width, height * 1.78) / scale)
    frame.style.width = canvas + 'px'
    frame.style.left = Math.max(0, (width - canvas * scale) / 2) + 'px'
    frame.style.height = Math.floor(height / scale) + 'px'
    frame.style.transform = 'scale(' + scale + ')'
  }
  const timeout = setTimeout(() => host.release?.(), 15000)
  const ready = event => {
    if (event.source !== frame.contentWindow || event.origin !== 'null' || event.data !== 'swan:ready') return
    frame.dataset.ready = 'true'
    frame.contentWindow.postMessage('swan:embedded', '*')
    removeEventListener('message', ready)
  }
  addEventListener('message', ready)
  host.release = () => {
    removeEventListener('message', ready)
    clearTimeout(timeout)
    host.replaceChildren()
    delete host.release
  }
  frame.src = frame.dataset.src
}

export function initialSite(content, params, motion) {
  const ids = params.getAll('item')
  if (ids.length !== 1 || !/^ms-[a-f0-9]{20}$/.test(ids[0]) || params.has('project')) return content
  const id = ids[0]
  const site = motion.get(id)
  if (!site?.html || site.id !== id || typeof site.title !== 'string') return content
  const title = site.title.slice(0, 160).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const html = content.toString('utf8')
  if (!html.includes(placeholder)) return content
  const markup = `<div id="swan-first-site"><style>
    body:has(#swan-first-site iframe) #content > main.ms-view { visibility:hidden }
    #swan-first-site section { position:absolute; z-index:1; top:120px; left:50%; transform:translateX(-50%); width:min(calc(100% - 3rem),1320px); padding-inline:calc(2px + clamp(20px,3vw,44px)); pointer-events:none }
    #swan-first-site strong { display:block; font-family:var(--font-display); font-size:clamp(22px,2.5vw,33px); line-height:1.2; letter-spacing:-.025em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
    #swan-first-site aside { position:relative; height:clamp(225px,calc(100dvh - 236px - clamp(26px,3vw,40px)),940px); margin-top:98px; border-radius:0 0 22px 22px; overflow:hidden; background:var(--stage) }
    #swan-first-site iframe { display:block; position:absolute; width:100%; height:100%; transform-origin:0 0; border:0; visibility:hidden }
    #swan-first-site iframe[data-ready] { visibility:visible; pointer-events:auto }
    @media(max-width:690px){
      #swan-first-site section {top:112px; padding-inline:18px}
      #swan-first-site aside {margin-top:158px; height:clamp(225px,calc(100dvh - 314px),940px)}
    }
    @media(max-width:639px){ #swan-first-site section {width:calc(100% - 2rem)} }
  </style><section><strong dir="auto">${title}</strong><aside><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" fetchpriority="high" title="${title}" data-src="/api/sites/${id}/html"></iframe></aside></section><script>(${startFrame.toString()})()</script></div>`
  return Buffer.from(html.replace(placeholder, () => markup))
}
