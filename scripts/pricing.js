// Plans and features for the pricing section. One source for the cards, the comparison table and the waitlist form.
// Free costs nothing. Pro and Business are one-time purchases, on sale today. Cloud is monthly or yearly, open now (SIGSHIP_CLOUD_ON_SALE=0 puts it back on the waitlist). Every paid feature carries a status: 'launch' (built and in use today) or the month
// it rolls out by. The site shows the status next to the feature, and a feature that misses its month is refunded on request.
import { RULES } from '../src/rules.js';

export const PLAN_IDS = ['free', 'pro', 'business', 'solo', 'team', 'agency'];

// Feature status: the label shown on the site, and its colour.
export const STATUS = {
  launch: { label: 'Live now', long: 'Built and in use today', c: 'go' },
  jan: { label: 'By January', long: 'Rolling out by January 2027', c: 'amber' },
  feb: { label: 'By February', long: 'Rolling out by February 2027', c: 'amber' },
};
export const REFUND_LINE = 'A feature that misses its date is refunded on request.';
// A plan item is a string (live today, no label) or [text, status].
export const item = (f) => (Array.isArray(f) ? { text: f[0], status: f[1] } : { text: f, status: '' });

export const TRACKS = [
  {
    id: 'self',
    label: 'Self-hosted',
    blurb: 'Runs on your machine and in your own GitHub. Your code never leaves.',
    plans: [
      {
        id: 'free',
        name: 'Free',
        tag: 'Available now',
        price: '$0',
        per: 'forever',
        tagline: 'The open source check for every AI-built app.',
        cta: { label: 'Get started free', href: '/check/' },
        alt: { label: 'Read the code', href: 'https://github.com/sigship/sigship' },
        lead: 'What you get today',
        items: [
          `${RULES.length} core checks`,
          'Unlimited repos, on your machine',
          'Terminal, browser dashboard and MCP',
          'Pull request check for GitHub',
          'Fix prompt for any AI tool',
          'JSON and Markdown output',
          'Open source under MIT',
          'Community support on GitHub',
          'Self-checked badge for your site',
          'Known vulnerable packages, opt-in online check',
        ],
      },
      {
        id: 'pro',
        name: 'Pro',
        tag: 'On sale',
        featured: true,
        price: '$149',
        sale: '$74.50', // launch week: 50% off with LAUNCH50, until LAUNCH_UNTIL in scripts/build-site.js
        per: 'one-time',
        note: 'Includes 1 year of new checks. Keep it forever.',
        tagline: 'Every check we have, on your own machine and CI.',
        cta: { label: 'Buy Pro', plan: 'pro' },
        lead: 'Everything in Free, plus',
        items: [
          ['Pro pack of 47 extra checks', 'launch'],
          ['Client-ready HTML report', 'launch'],
          ['Pull request comments and nightly checks', 'launch'],
          ['Slack alert when a nightly check fails', 'launch'],
          ['Secrets in your git history', 'launch'],
          ['Prompts tuned for Lovable, Cursor, Bolt and more', 'launch'],
          ['Pre-commit hook and GitHub code scanning', 'launch'],
          ['Accepted risks file', 'launch'],
          ['Pre-launch checklist PDF', 'launch'],
          ['Deep Supabase policy check', 'launch'],
          ['Security headers and login rate limits', 'launch'],
          ['Deep self-check badge', 'launch'],
          ['Hallucinated and look-alike packages', 'jan'],
          'Pro checks on 5 repos; the free checks stay unlimited',
          'Unlimited team members',
          'Email support',
        ],
      },
      {
        id: 'business',
        name: 'Business',
        tag: 'On sale',
        price: '$499',
        sale: '$249.50',
        per: 'one-time',
        note: 'Includes 1 year of new checks. Keep it forever.',
        tagline: 'For studios and agencies shipping client apps.',
        cta: { label: 'Buy Business', plan: 'business' },
        lead: 'Everything in Pro, plus',
        items: ['Pro checks on 25 repos; the free checks stay unlimited', ['White-label client reports', 'launch'], 'Priority support', 'Unlimited team members'],
      },
    ],
  },
  {
    id: 'cloud',
    label: 'Cloud',
    blurb: 'We run it for you. Connect a repo, and SIGSHIP keeps watch on your code and your live site.',
    plans: [
      {
        id: 'solo',
        note: 'Yearly billing saves 20%. Cancel anytime. 14-day trial: card needed, nothing charged until day 14.',
        name: 'Solo',
        tag: 'Waitlist',
        price: '$19',
        monthly: '$24',
        // The Solo Founder welcome offer, on monthly billing only: `price` a month for the first `months` months, then
        // `then` (the regular monthly price). It has no end date and a real cap of `seats`, counted by the Cloud app.
        // It takes the place of the launch-week discount on Solo monthly; the two never stack. scripts/build-site.js draws it.
        founder: { price: '$2', months: 2, seats: 500, then: '$24', pill: 'Solo Founder welcome offer', line: 'Welcome offer for solo founders shipping in 2027.' },
        per: 'a month, billed yearly',
        perMonthly: 'a month, billed monthly',
        tagline: 'For a founder with an app in production.',
        cta: { label: 'Join the waitlist', plan: 'solo' },
        lead: 'All Pro checks, plus',
        items: [
          ['Connect through GitHub, for apps from Lovable, Bolt, Replit and v0', 'launch'],
          ['Checks on every push and every night', 'jan'],
          ['Live site scan, 1 site daily', 'launch'],
          ['Live Supabase probe', 'jan'],
          ['SSL, domain and downtime alerts', 'jan'],
          ['New vulnerability alerts', 'jan'],
          ['Launch readiness score and history', 'jan'],
          ['Automatic re-check after a fix', 'jan'],
          ['Checked daily badge, drawn by sigship.dev', 'launch'],
          ['3 projects, email alerts and support', 'launch'],
        ],
      },
      {
        id: 'team',
        note: 'Yearly billing saves 20%. Cancel anytime. 14-day trial: card needed, nothing charged until day 14.',
        name: 'Team',
        tag: 'Waitlist',
        featured: true,
        price: '$59',
        monthly: '$74',
        per: 'a month, billed yearly',
        perMonthly: 'a month, billed monthly',
        tagline: 'For small teams shipping every week.',
        cta: { label: 'Join the waitlist', plan: 'team' },
        lead: 'Everything in Solo, plus',
        items: [
          ['10 projects and 5 seats', 'launch'],
          ['Live site scans, 10 sites hourly', 'feb'],
          ['Draft fix pull requests for simple problems', 'feb'],
          ['Pull request comments and merge block', 'feb'],
          ['Slack, Discord and email alerts', 'launch'],
          ['Roles and activity log', 'feb'],
          ['Live-checked badge with a clean-days streak', 'launch'],
          'Priority support',
        ],
      },
      {
        id: 'agency',
        note: 'Yearly billing saves 20%. Cancel anytime. 14-day trial: card needed, nothing charged until day 14.',
        name: 'Agency',
        tag: 'Waitlist',
        price: '$149',
        monthly: '$186',
        per: 'a month, billed yearly',
        perMonthly: 'a month, billed monthly',
        tagline: 'For agencies running many client apps.',
        cta: { label: 'Join the waitlist', plan: 'agency' },
        lead: 'Everything in Team, plus',
        items: [['30 projects and 15 seats', 'launch'], ['Live site scans, 30 sites hourly', 'feb'], ['White-label client reports', 'feb'], ['An alert channel per client', 'feb'], ['Sign in with Google or GitHub', 'jan'], 'Onboarding call'],
      },
    ],
  },
];

// The Solo Founder welcome offer, shared with the site Worker (worker/site.js) for the seat cap.
export const FOUNDER = TRACKS.flatMap((t) => t.plans).find((p) => p.id === 'solo').founder;

// Comparison table. A cell is true (included), false (not included) or text. Order: free, pro, business, solo, team, agency.
// The fourth field is the status: one key for the row, or one key per plan ('' for a plan where the cell is live or empty).
const all = [true, true, true, true, true, true];
const paid = [false, true, true, true, true, true];
const cloud = [false, false, false, true, true, true];
const selfPaid = [false, true, true, false, false, false];
const selfDec = ['', 'jan', 'jan', 'jan', 'jan', 'jan'];
const selfLive = ['', 'launch', 'launch', 'jan', 'jan', 'jan']; // built for Pro and Business; not yet in Cloud
// Built for Pro, Business and Cloud. A Cloud column says 'launch' only where the Cloud app has the code and a passing test.
const cloudLive = ['', 'launch', 'launch', 'launch', 'launch', 'launch'];

export const FEATURES = [
  {
    group: 'Plan',
    rows: [
      ['Repos or projects', `The ${RULES.length} free checks run on as many repos as you like, on every plan, including after you buy. The number is how many repos get the Pro checks (Pro and Business) or are watched for you (Cloud).`, ['Unlimited', 'Unlimited, Pro checks on 5', 'Unlimited, Pro checks on 25', '3', '10', '30']],
      ['Team members', 'Who can use it. Self-hosted plans have no seat limit.', ['Unlimited', 'Unlimited', 'Unlimited', '1', '5', '15']],
      ['New checks and updates', 'Pro and Business are paid once and include a year of new checks. You keep what you have after that. Cloud plans get every new check while they run.', ['Always', '1 year', '1 year', 'Always', 'Always', 'Always']],
    ],
  },
  {
    group: 'Checks',
    rows: [
      [`${RULES.length} core checks`, 'Leaked keys, committed .env files, open Supabase tables, unverified Stripe webhooks, AI routes with no spending brake and more.', all],
      ['Pro pack, 47 checks', 'Database policies that let users change their own role or plan, or read other people\'s personal data; edge functions, server actions and database functions that never check the caller; prices and email recipients taken from the request; Firebase rules any signed-in user passes; open storage buckets, routes that change data with no auth, payment webhooks, upload limits, open redirects, weak session cookies, AI prompt and output checks, and Next.js versions with known holes, React2Shell included.', paid, cloudLive],
      ['Known vulnerable packages', 'An opt-in online check: add --online and SIGSHIP sends package names and versions to the OSV advisory database, nothing else. Free for everyone.', all],
      ['Deep Supabase policy check', 'Finds policies that exist but do not restrict anything, the service key used in the browser, and email confirmation turned off.', paid, cloudLive],
      ['Security headers', 'Content security policy, clickjacking protection and HSTS in your Next.js, Vercel or Netlify config.', paid, cloudLive],
      ['Login and signup rate limits', 'Catches auth endpoints anyone can hammer with guesses.', paid, cloudLive],
      ['Hallucinated and look-alike packages', 'AI tools sometimes invent package names, and attackers register them. SIGSHIP flags packages that look wrong.', paid, ['', 'jan', 'jan', 'launch', 'launch', 'launch']],
      ['Secrets in git history', 'Finds keys that were committed once and deleted later. They are still in your history.', paid, selfLive],
      ['AI app checks', 'User input pasted into system prompts, and AI output rendered as raw HTML.', paid, cloudLive],
      ['More payment webhooks', 'Paddle, Lemon Squeezy and Polar, as well as Stripe and Razorpay.', paid, cloudLive],
    ],
  },
  {
    group: 'Fix',
    rows: [
      ['Fix prompt for any AI tool', 'Every finding as one prompt you can paste into your AI tool.', all],
      ['Prompts tuned for your tool', 'Fix prompts written for Lovable, Cursor, Bolt, Claude Code and Replit.', paid, cloudLive],
      ['Draft fix pull requests for simple problems', 'SIGSHIP opens a draft pull request with the fix for three mechanical problems: a CORS wildcard, a secret in logs and a missing lockfile. You review and merge it.', [false, false, false, false, true, true], 'feb'],
      ['Automatic re-check after a fix', 'Push a fix, and SIGSHIP checks again on its own.', cloud, 'jan'],
    ],
  },
  {
    group: 'Where it runs',
    rows: [
      ['Terminal, browser dashboard and MCP', 'Run it yourself, click through results in your browser, or give it to your coding agent.', all],
      ['Pull request check', 'A GitHub check that fails when a change brings a serious problem back.', all],
      ['Pre-commit hook', 'Stops a secret before it is ever committed.', selfPaid, 'launch'],
      ['GitHub code scanning', 'Findings appear in the Security tab of your GitHub repo.', paid, selfLive],
      ['Pull request comments and nightly checks', 'Results posted on each pull request, and a check every night.', paid, ['', 'launch', 'launch', 'jan', 'jan', 'jan']],
      ['Connect through GitHub', 'Connect apps from Lovable, Bolt, Replit and v0 through their GitHub sync. Nothing to install.', cloud, 'launch'],
    ],
  },
  {
    group: 'Watch',
    rows: [
      ['Live site scan', 'Checks your deployed site from the outside: exposed .env or .git, source maps, missing headers and open admin pages.', [false, false, false, '1 site, daily', '10 sites, hourly', '30 sites, hourly'], ['', '', '', 'launch', 'feb', 'feb']],
      ['Live Supabase probe', 'Tries your public key the way an attacker would and reports which tables it can read, never the rows.', cloud, 'jan'],
      ['SSL, domain and downtime alerts', 'Warns you before a certificate or domain expires, and when the site goes down.', cloud, 'jan'],
      ['New vulnerability alerts', 'Tells you when a package you use gets a new security advisory.', cloud, 'jan'],
    ],
  },
  {
    group: 'Reports',
    rows: [
      ['Terminal, JSON and Markdown output', 'For people, scripts and pull request comments.', all],
      ['Client-ready report', 'A clean HTML report to send to a client or investor.', paid, ['', 'launch', 'launch', 'jan', 'jan', 'jan']],
      ['Pre-launch checklist', 'A one-page checklist showing what was checked before launch. Print it to PDF.', paid, selfLive],
      ['White-label reports', 'Your logo and name on client reports.', [false, false, true, false, false, true], ['', '', 'launch', '', '', 'feb']],
      ['Launch readiness score and history', 'A score from 0 to 100 with a published formula, and a graph of your app getting safer.', cloud, 'jan'],
      ['Badge for your site', 'Comes with the plan, never sold alone. Each badge has its own ID and links to its record on sigship.dev. It never claims your app is certified.', ['Self-checked', 'Deep self-check', 'Deep self-check', 'Checked daily', 'Live-checked', 'Live-checked'], cloudLive],
    ],
  },
  {
    group: 'Team and control',
    rows: [
      ['Accepted risks file', 'Mark a finding as known, with a reason and an expiry date, so it stops blocking.', paid, cloudLive],
      ['Alerts', 'Where SIGSHIP tells you when something turns NO-GO.', [false, 'Slack', 'Slack', 'Email', 'Slack, Discord, email', 'All, plus a channel per client'], ['', 'launch', 'launch', 'launch', 'launch', 'feb']],
      ['Roles and activity log', 'Who can do what, and a record of what changed.', [false, false, false, false, true, true], 'feb'],
      ['Sign in with Google or GitHub', 'One click to sign in. No passwords to keep.', cloud, 'jan'],
    ],
  },
  {
    group: 'Support',
    rows: [['Support', 'How to reach us.', ['Community', 'Email', 'Priority', 'Email', 'Priority', 'Onboarding call']]],
  },
];

// What each card says, in plain words: who the plan is for, and 4 or 5 things you get. The comparison table keeps the
// full list. A point is a string (live today) or [text, status] for one still rolling out (shown as "from January").
// Keep these true to the items above and to what the Cloud app does today.
export const PLAIN = {
  free: {
    who: 'For checking any app, any time. No account needed.',
    points: [`${RULES.length} checks for the mistakes AI builders make`, 'Check as many apps as you like', 'A fix prompt for Lovable, Cursor, Bolt and Claude Code', 'Runs on your computer: your code never leaves'],
  },
  pro: {
    who: 'For developers who want every check, paid once.',
    points: ['Everything in Free, plus 47 deeper checks', 'A report you can hand to a client', 'Nightly checks and pull request comments in your own GitHub', 'Pro checks on 5 apps', 'Pay once and keep it, with a year of new checks'],
  },
  business: {
    who: 'For studios shipping apps for clients.',
    points: ['Everything in Pro, on 25 apps', "Your studio's name on client reports", 'Priority support', 'Unlimited team members'],
  },
  solo: {
    who: 'For one founder with an app people use.',
    badge: 'Best for solo founders',
    points: ['Connect your Lovable, Bolt, Replit or v0 app through GitHub', 'Checked every night, with an email when the verdict changes', `All ${RULES.length + 47} checks, in plain words, with a fix prompt`, 'A Checked daily badge for your site', '3 apps'],
  },
  team: {
    who: 'For small teams shipping every week.',
    points: ['Everything in Solo, for 10 apps and 5 people', 'Checked on every push, as well as every night', 'Slack, Discord and email alerts', 'A Live-checked badge with a clean-days streak', 'Priority support'],
  },
  agency: {
    who: 'For agencies running many client apps.',
    points: ['Everything in Team, for 30 apps and 15 people', ["Your agency's name on client reports", 'feb'], ['An alert channel for each client', 'feb'], 'An onboarding call and priority support'],
  },
};

