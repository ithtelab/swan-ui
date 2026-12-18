import test from 'node:test'
import assert from 'node:assert/strict'
import {siteIndexMemory} from '../src/site/collection/site-index-memory.ts'

test('案例返回复用列表，后台刷新有期限且只缓存已知发布版本',()=>{
  let now=100
  const store=siteIndexMemory(()=>now)
  store.save('/api/sites',2,[])
  store.save('/api/community',2,['site'])
  assert.deepEqual(store.read('/api/sites',2),{data:[],fresh:true})
  assert.equal(store.read('/api/sites',undefined),undefined)
  now+=21000
  assert.deepEqual(store.read('/api/community',2),{data:['site'],fresh:false})
  assert.equal(store.read('/api/sites',3),undefined)
  assert.equal(store.read('/api/sites',2),undefined)
  now+=300000
  assert.equal(store.read('/api/community',2),undefined)
})
test('仅缓存列表，拒绝或下架后可清空，不能复用详情或账号数据',()=>{
  const store=siteIndexMemory()
  for(const path of ['/api/sites/ms-test','/api/sites/ms-test/source','/api/me','/api/network']){
    store.save(path,1,['private'])
    assert.equal(store.read(path,1),undefined)
  }
  store.save('/api/sites',1,[1])
  store.clear('/api/sites')
  assert.equal(store.read('/api/sites',1),undefined)
})
