/* Sending email. Two providers over plain HTTPS (no packages): Resend and Brevo.
   Configure with environment variables:
     MAIL_PROVIDER   resend | brevo        (optional: guessed from whichever API key is present)
     RESEND_API_KEY / BREVO_API_KEY
     MAIL_FROM       "Orbweave <orbweave@your-domain>"   (Resend without a domain: leave unset, it uses onboarding@resend.dev, which only reaches the account owner's own address)
   With nothing configured there is no mailer: messages go to the Owner's outbox instead, to be passed on by hand. */
import { env } from './env.mjs';

const parseFrom = s => { const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(s || ''); return m ? { name: m[1].replace(/^"|"$/g, '') || 'Orbweave', email: m[2] } : { name: 'Orbweave', email: String(s || '').trim() }; };

export function createMailer({ fetchImpl = globalThis.fetch, getEnv = env } = {}) {
  const resend = getEnv('RESEND_API_KEY'), brevo = getEnv('BREVO_API_KEY');
  const want = (getEnv('MAIL_PROVIDER') || '').toLowerCase();
  const provider = want === 'brevo' && brevo ? 'brevo' : want === 'resend' && resend ? 'resend' : resend ? 'resend' : brevo ? 'brevo' : '';
  if (!provider) return null;
  const from = getEnv('MAIL_FROM') || (provider === 'resend' ? 'Orbweave <onboarding@resend.dev>' : '');
  if (!from) return { kind: provider, from: '', async send() { return { sent: false, error: 'MAIL_FROM is not set (Brevo needs a sender address you verified in Brevo).' }; } };
  const f = parseFrom(from);
  return {
    kind: provider, from,
    async send({ to, subject, text }) {
      try {
        let res;
        if (provider === 'resend') res = await fetchImpl('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer ' + resend, 'content-type': 'application/json' }, body: JSON.stringify({ from: `${f.name} <${f.email}>`, to: [to], subject, text }) });
        else res = await fetchImpl('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': brevo, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ sender: { name: f.name, email: f.email }, to: [{ email: to }], subject, textContent: text }) });
        if (res.ok) return { sent: true };
        let detail = ''; try { detail = (await res.text()).slice(0, 200); } catch (_) {}
        return { sent: false, error: `${provider} answered ${res.status}${detail ? ': ' + detail : ''}` };
      } catch (e) { return { sent: false, error: `${provider} could not be reached: ${e && e.message || e}` }; }
    },
  };
}

/* the wording of every message */
const sign = '\n\nOrbweave';
export const templates = {
  verify: ({ code }) => ({ subject: 'Your Orbweave verification code', text: `Your verification code is ${code}\n\nIt works for 15 minutes. If you did not ask for it, ignore this message.${sign}` }),
  reset: ({ code }) => ({ subject: 'Reset your Orbweave password', text: `Your password reset code is ${code}\n\nIt works for 15 minutes. If you did not ask for it, ignore this message; your password stays as it is.${sign}` }),
  email: ({ code }) => ({ subject: 'Confirm your email address for Orbweave', text: `Your confirmation code is ${code}\n\nIt works for 15 minutes.${sign}` }),
  already: () => ({ subject: 'You already have an Orbweave account', text: `Someone, probably you, tried to create an Orbweave account with this address, but one already exists. Sign in instead, or use "Forgot password" on the sign-in page.${sign}` }),
  invite: ({ by, ws, role, link }) => ({ subject: `${by} invited you to ${ws} on Orbweave`, text: `${by} invited you to the workspace "${ws}" as ${role}.\n\nCreate your account to accept:\n${link}\n\nThe link works for 14 days and only with this email address.${sign}` }),
  added: ({ by, ws, role, link }) => ({ subject: `${by} added you to ${ws} on Orbweave`, text: `${by} gave you access to the workspace "${ws}" as ${role}.\n\nOpen Orbweave and sign in:\n${link}${sign}` }),
  viewlink: ({ by, ws, link }) => ({ subject: `${by} shared ${ws} with you (view only)`, text: `${by} shared the workspace "${ws}" with you. You can look at it, but not change it, and you do not need an account.\n\nOpen it here:\n${link}\n\nAnyone who has this link can view the workspace, so do not forward it.${sign}` }),
};
