// Values the Worker shares with its tests. They live here, not in site.js, because the Workers runtime treats every
// named export of the main module as an entrypoint and refuses one that is not a function (wrangler dev fails to start).
// site.js imports these and exports only functions.

// The launch-week offer: /buy/<plan> uses the launch checkout pages until the end of Sunday 6 December 2026, Pacific.
export const LAUNCH_UNTIL = Date.parse('2026-12-07T08:00:00Z');

// Topics of the support form (/support/ and npx sigship report).
export const SUPPORT_TOPICS = {
  bug: 'Something is broken',
  result: 'Wrong result (false alarm or missed problem)',
  licence: 'Licence key or Pro checks',
  billing: 'Payment, invoice or refund',
  account: 'Cloud account or sign-in',
  security: 'Security problem in SIGSHIP',
  idea: 'Idea or a check to add',
  other: 'Something else',
};

// Product Hunt badges, each served at /ph/<kind>-<theme>.svg: where the live picture comes from, and the saved copy.
const PH_POST = '1308610';
const PH_PRODUCT = '1370783';
const PH_WIDGETS = 'https://api.producthunt.com/widgets/embed-image/v1';
export const PH_BADGES = {
  featured: { src: (theme) => `${PH_WIDGETS}/featured.svg?post_id=${PH_POST}&theme=${theme}`, saved: (theme) => `/media/product-hunt-${theme}.svg` },
  follow: { src: (theme) => `${PH_WIDGETS}/follow.svg?product_id=${PH_PRODUCT}&theme=${theme}`, saved: (theme) => `/media/product-hunt-follow-${theme}.svg` },
  review: { src: (theme) => `${PH_WIDGETS}/product_review.svg?product_id=${PH_PRODUCT}&theme=${theme}`, saved: (theme) => `/media/product-hunt-review-${theme}.svg` },
};
