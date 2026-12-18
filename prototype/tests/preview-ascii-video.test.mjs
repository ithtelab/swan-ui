import assert from 'node:assert/strict'
import test from 'node:test'
import { createContext,runInContext } from 'node:vm'
import { frames,policy } from '../src/preview-frame.mjs'
import { previewCompiler } from '../src/compile-service.mjs'
import { fitDocument } from '../src/frame-layout.mjs'
import { keyFor,mediaStore } from '../src/preview-assets.mjs'

const url='https://assets.21st.dev/ascii-recipes/videos/user_a/test.mp4'
const source=`"use client"

// Generated ASCII art
export function AsciiArt({ className }: { className?: string }) {
  return (
    <video
      className={className}
      src={"${url}"}
      poster={"https://assets.21st.dev/ascii-recipes/thumbnails/user_a/test.webp"}
      autoPlay
      loop
      muted
      playsInline
      aria-label={"A & <script> — animated ASCII art"}
      style={{
        display: "block",
        width: "100%",
        height: "100%",
        objectFit: "cover",
      }}
    />
  )
}
`
const sample=(content=source)=>({category:'hero',files:[{path:'ascii.tsx',content}]})

test('纯视频跳过编译，保留沙箱和本地媒体重写，只有显式离线缩略图可以使用海报',async t=>{
  t.mock.method(previewCompiler,'snapshots',()=>()=>assert.fail('unexpected compilation'))
  const media=mediaStore({dir:'.tmp/nonexistent-preview-assets',mode:'local',offline:true,registeredOnly:true})
  assert.match(policy,/sandbox allow-scripts;/)
  for(const ext of ['mp4','webm']){
    const video=url.replace('mp4',ext)
    const content=source.replace(url,video)
    const item=sample(content)
    for(const poster of [false,true])for(const tile of [false,true]){
      const html=await frames(new Map(),{poster})(item,tile)
      if(poster&&tile){
        assert.match(html,/<img /)
        assert.doesNotMatch(html,/<video /)
        continue
      }
      assert.match(html,/<video muted autoplay playsinline loop/)
      assert.match(html,/A &amp; &lt;script&gt;/)
      assert.doesNotMatch(html,/<img |poster=|thumbnails|__swanInputs/)
      const doc=fitDocument(html,media,{tile})
      assert.ok(doc.includes('/preview-assets/'+keyFor(video)+'.auto'))
      assert.doesNotMatch(doc,/assets\.21st\.dev/)
    }
    assert.equal(item.files[0].content,content)
  }
})

test('首帧前不报告就绪，媒体失败可由父窗口重试',async()=>{
  const html=await frames(new Map())(sample(),false)
  const messages=[]
  const parent={postMessage:value=>messages.push(value)}
  const context=createContext({parent,document:{addEventListener(){}},addEventListener(){}})
  context.window=context
  runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],context)
  const fire=event=>runInContext(html.match(new RegExp('on'+event+'="([^"]+)"'))[1],context)
  assert.equal(messages.length,0)
  fire('error')
  assert.equal(messages[0].type,'swan:unavailable')
  assert.equal(messages[0].reason,'media')
  fire('loadeddata')
  fire('playing')
  assert.deepEqual(messages.slice(1),['swan:ready'])
})

test('额外逻辑、属性、非白名单地址以及多文件组件保留编译流程',async t=>{
  const compile=t.mock.fn(()=>null)
  t.mock.method(previewCompiler,'snapshots',()=>compile)
  const render=frames(new Map())
  const multi=sample()
  multi.files.push({path:'extra.ts',content:'export const value = 1'})
  const variants=[multi,sample(source+'export const extra = 1'),
    sample(source.replace('return (','run(); return (')),
    sample(source.replace('autoPlay','onClick={run} autoPlay')),
    sample(source.replace('assets.21st.dev','other.example'))]
  for(const item of variants)await render(item,false)
  assert.equal(compile.mock.callCount(),variants.length)
})
