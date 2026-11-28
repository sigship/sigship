import { ErrorBoundary } from 'react-error-boundary';
import App from './App';
export const Root = () => <ErrorBoundary fallback={<p>Something went wrong.</p>}><App /></ErrorBoundary>;
