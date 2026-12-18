const messages = {
  signup: ['注册账号', '确认注册邮箱', '请在注册页面输入以下验证码，确认你的邮箱地址。'],
  reset: ['找回密码', '重置密码', '请在找回密码页面输入以下验证码，然后设置新密码。'],
  bind: ['绑定邮箱', '确认绑定邮箱', '请在账号设置中输入以下验证码，将此邮箱绑定到你的账号。'],
  close: ['注销账号', '确认注销申请', '如果你确定要注销账号，请在注销页面输入以下验证码。'],
  cancel: ['撤销注销', '撤销注销申请', '请在撤销注销页面输入以下验证码，保留你的账号。'],
  test: ['发件测试', '测试邮件已送达', '以下验证码仅用于预览邮件样式，无需输入。'],
}

export function verificationMail(action, code) {
  if (typeof action !== 'string' || !Object.hasOwn(messages, action)) throw new TypeError('未知的邮件用途')
  if (typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) throw new TypeError('验证码应为六位数字')

  const [purpose, title, instruction] = messages[action]
  const test = action === 'test'
  const subject = '天鹅 UI · ' + purpose + (test ? '' : '验证码')
  const validity = test ? '正式验证码 10 分钟内有效，仅可使用一次' : '10 分钟内有效，仅可使用一次'
  const note = test ? '这封邮件用于检查发件配置。' : '请勿转发邮件或向他人透露验证码。'
  const ignore = '如非本人操作，请忽略此邮件。'
  const text = [subject, title, instruction, code, validity, note + ignore].join('\n\n')

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>${subject}</title>
  <style>
    @media only screen and (max-width:480px) {
      .outer {padding:16px 10px!important}
      .inner {padding:24px 20px!important}
      .code {font-size:32px!important;letter-spacing:5px!important;padding-left:5px!important}
    }
    @media (prefers-color-scheme:dark) {
      .page {background-color:#10131b!important}
      .card {background-color:#1b202c!important;border-color:#343b4c!important}
      .heading {color:#f3f6ff!important}
      .copy {color:#d4daeb!important}
      .muted {color:#b0b9cf!important;border-color:#343b4c!important}
      .panel {background-color:#262e46!important}
      .code {color:#b6c8ff!important}
    }
  </style>
</head>
<body class="page" style="margin:0;padding:0;background-color:#f4f6fb">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="page" bgcolor="#f4f6fb">
    <tr><td align="center" class="outer" style="padding:44px 16px">
      <!--[if mso]><table role="presentation" width="520" align="center"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="card" bgcolor="#ffffff" style="max-width:520px;border:1px solid #e2e7f1;border-radius:20px">
        <tr><td align="left" class="inner" style="padding:34px 40px;font-family:Arial,'PingFang SC','Microsoft YaHei',sans-serif">
          <p class="heading" style="margin:0 0 28px;font-size:18px;font-weight:bold;line-height:26px;color:#18233e">天鹅 UI</p>
          <h1 class="heading" style="margin:0 0 10px;font-size:24px;line-height:34px;color:#18233e">${title}</h1>
          <p class="copy" style="margin:0 0 22px;font-size:15px;line-height:25px;color:#414e69">${instruction}</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="panel" bgcolor="#eff3ff" style="border-radius:12px">
            <tr><td align="center" style="padding:20px 4px">
              <div dir="ltr" class="code" style="font-family:Consolas,'Courier New',monospace;font-size:38px;line-height:48px;font-weight:bold;letter-spacing:7px;padding-left:7px;white-space:nowrap;color:#284bc0">${code}</div>
              <p class="muted" style="margin:6px 0 0;font-size:13px;line-height:21px;color:#52617c">${validity}</p>
            </td></tr>
          </table>
          <p class="muted" style="margin:26px 0 0;padding-top:18px;border-top:1px solid #e2e7f1;font-size:13px;line-height:22px;color:#59677f">${note}<br>${ignore}</p>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`
  return { subject, html, text }
}
