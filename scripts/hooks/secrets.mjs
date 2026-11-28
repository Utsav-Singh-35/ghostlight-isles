// Finds things that look like real secrets in text: database URLs with passwords, OAuth client
// secrets and refresh tokens, cloud and Git host tokens, private keys. Placeholders such as
// `<password>` or `PASSWORD` are ignored. Used by the commit gate and the prompt guard.

const PATTERNS = [
  { kind: 'a MongoDB connection string with a password', re: /mongodb(?:\+srv)?:\/\/[^:\s/@]+:([^@\s]+)@/g, placeholder: (m) => /^(<[^>]*>|\*+|password|pass|PASSWORD|\$\{[^}]*\}|x+)$/i.test(m[1] ?? '') },
  { kind: 'a Google OAuth client secret', re: /GOCSPX-[A-Za-z0-9_-]{20,}/g },
  { kind: 'a Google refresh token', re: /\b1\/\/0[A-Za-z0-9_-]{30,}/g },
  { kind: 'an ImageKit private key', re: /\bprivate_[A-Za-z0-9+/=]{20,}/g },
  { kind: 'an AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { kind: 'a GitHub token', re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g },
  { kind: 'a Netlify token', re: /\bnfp_[A-Za-z0-9]{30,}\b/g },
  { kind: 'a private key', re: /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/g },
  { kind: 'a JWT signing secret', re: /JWT_SECRET\s*[=:]\s*["']?([A-Za-z0-9+/=_-]{24,})/g, placeholder: (m) => /^(change|replace|your|example|x{8,})/i.test(m[1] ?? '') },
];

/** Every secret-looking match in the text, as `{ kind, sample }` with the sample masked. */
export function findSecrets(text) {
  const found = [];
  for (const p of PATTERNS) {
    for (const m of text.matchAll(p.re)) {
      if (p.placeholder?.(m)) continue;
      const s = m[0];
      found.push({ kind: p.kind, sample: `${s.slice(0, 10)}…${'*'.repeat(6)}` });
    }
  }
  return found;
}
