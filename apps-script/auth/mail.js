// AUTH-5 email delivery. MailApp only. Never log subject/body, never persist
// plaintext passwords or reset codes. Fail closed if MailApp is unavailable
// or sendEmail throws. Inject sendMail in tests.

var AUTH_MAIL_GENERIC_FAILURE = 'The request could not be completed.';

function createAuthMail(deps) {
  var injected = deps && typeof deps.sendMail === 'function' ? deps.sendMail : null;

  function send(input) {
    var to = String(input && input.to || '').trim().toLowerCase();
    var subject = String(input && input.subject || '');
    var body = String(input && input.body || '');
    if (!to || !subject || !body) throw appError('INTERNAL_ERROR', AUTH_MAIL_GENERIC_FAILURE);
    try {
      if (injected) {
        injected({ to: to, subject: subject, body: body });
        return { ok: true };
      }
      if (typeof MailApp === 'undefined' || typeof MailApp.sendEmail !== 'function') {
        throw appError('INTERNAL_ERROR', AUTH_MAIL_GENERIC_FAILURE);
      }
      MailApp.sendEmail(to, subject, body);
      return { ok: true };
    } catch (error) {
      if (error && error.expose && error.code === 'INTERNAL_ERROR') throw error;
      throw appError('INTERNAL_ERROR', AUTH_MAIL_GENERIC_FAILURE);
    }
  }

  return { send: send };
}

function authPasswordEmailBody(name, password, brandName) {
  var who = String(name || 'there');
  var brand = String(brandName || 'StockFlow');
  return (
    'Hello ' + who + ',\n\n' +
    'Your ' + brand + ' account is ready. Sign in with this email and the password below.\n\n' +
    password + '\n\n' +
    'This password stays valid until you request a reset from the sign-in page. Do not share it.\n\n' +
    brand
  );
}

function authResetCodeEmailBody(name, code, brandName) {
  var who = String(name || 'there');
  var brand = String(brandName || 'StockFlow');
  return (
    'Hello ' + who + ',\n\n' +
    'A password reset was requested for this email. Enter this code in ' + brand + ' within 30 minutes:\n\n' +
    code + '\n\n' +
    'If you did not request this, you can ignore this message.\n\n' +
    brand
  );
}
