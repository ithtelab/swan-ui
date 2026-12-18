import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {copyAccounts} from '../src/account-backup.mjs'
import {ensureMemberNumbers} from '../src/member-number.mjs'
test('历史用户依顺序编号，备份恢复不复用已注销的最高 UID', t=>{
 const dir=mkdtempSync(join(tmpdir(),'swan-uid-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const path=join(dir,'a.db'),copy=join(dir,'backup'),restore=join(dir,'b.db')
 const db=new DatabaseSync(path)
 const insert=(d,id)=>d.prepare("INSERT INTO accounts VALUES(?,?,?,x'00',x'00','{}')").run(id,id,id)
 try{
  db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY, login TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
    salt BLOB NOT NULL, password_hash BLOB NOT NULL,state TEXT NOT NULL) STRICT;
    CREATE TABLE sessions(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL,account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE) STRICT;
    CREATE INDEX sessions_expiry ON sessions(expires);`)
  insert(db,'z');insert(db,'a');ensureMemberNumbers(db);ensureMemberNumbers(db)
  insert(db,'gone');db.exec("DELETE FROM accounts WHERE id='gone'")
 }finally{db.close()}
 copyAccounts(['backup',path,copy]);copyAccounts(['restore',copy,restore])
 const r=new DatabaseSync(restore)
 try{
  ensureMemberNumbers(r);insert(r,'new')
  assert.deepEqual(r.prepare('SELECT * FROM member_numbers ORDER BY uid').all().map(x=>[x.account,x.uid]),[['z',1],['a',2],['new',4]])
 }finally{r.close()}
})
