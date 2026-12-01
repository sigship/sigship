import { withSentryConfig } from '@sentry/nextjs';
const nextConfig = { typescript: { ignoreBuildErrors: true } };
export default withSentryConfig(nextConfig, { silent: true });
