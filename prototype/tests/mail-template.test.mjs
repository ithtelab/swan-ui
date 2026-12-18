import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verificationMail } from '../src/mail-template.mjs'

const actions = {
  signup: '注册账号', reset: '找回密码', bind: '绑定邮箱',
  close: '注销账号', cancel: '撤销注销', test: '发件测试',
}

for (const [action, purpose] of Object.entries(actions)) {
  test(`${purpose}邮件明确用途，两个版本均保留完整验证码`, () => {
    const code = '001237'
    const { subject, text, html } = verificationMail(action, code)
    assert.ok(subject.includes('天鹅 UI') && subject.includes(purpose))
    assert.doesNotMatch(subject, /\d{6}|[\r\n]/)
    assert.match(text, /^001237$/m)
    assert.match(html, />001237</)
    for (const body of [text, html]) {
      assert.ok(body.includes(subject))
      assert.deepEqual(body.match(/\d{6}/g), [code])
      assert.match(body, /10 分钟内有效，仅可使用一次/)
      assert.match(body, /如非本人操作/)
      assert.match(body, action === 'test' ? /无需输入/ : /请勿转发邮件或向他人透露验证码/)
    }
    assert.match(html, /name="viewport"/)
    assert.match(html, /prefers-color-scheme:\s*dark/)
    assert.doesNotMatch(html, /<\s*(?:script|img|iframe|link|a|form)\b|\b(?:src|href)\s*=|url\s*\(|@import|https?:/i)
  })
}

test('模板拒绝未知用途及不规范验证码，错误消息不回显输入', () => {
  for (const action of ['constructor', '__proto__', 'other', ['signup'], null]) {
    assert.throws(() => verificationMail(action, '123456'), { name: 'TypeError', message: '未知的邮件用途' })
  }
  for (const code of ['12345', '1234567', '123456\n', ' 123456', '１２３４５６', '<html>', 123456, null]) {
    assert.throws(() => verificationMail('signup', code), { name: 'TypeError', message: '验证码应为六位数字' })
  }
})
