// npx sigship report: the help page with the topic and a little context filled in. Never code, file names or findings.
export const TOPICS = ['bug', 'result', 'licence', 'billing', 'account', 'security', 'idea', 'other'];
const ALIASES = { 'false-positive': 'result', 'false-alarm': 'result', wrong: 'result', missed: 'result', license: 'licence', key: 'licence', payment: 'billing', refund: 'billing' };

export function reportUrl({ topic, version = '', os = '', node = '', source = 'cli' } = {}) {
  const t = String(topic || '').toLowerCase();
  const picked = TOPICS.includes(t) ? t : ALIASES[t] || 'bug';
  const q = new URLSearchParams({ topic: picked, source, version: String(version).slice(0, 20), os: String(os).slice(0, 40), node: String(node).slice(0, 20) });
  return `https://sigship.dev/support/?${q}#report`;
}
