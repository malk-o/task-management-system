import { Link, useLocation } from 'react-router-dom';
import { EmptyState } from '../components/ui';

/** Shown for any address that is not a page of the app. */
export default function NotFoundPage() {
  const { pathname } = useLocation();
  return (
    <section>
      <h2>Page not found</h2>
      <p className="subtitle">The address you opened does not exist.</p>
      <EmptyState
        title="We can&rsquo;t find that page"
        action={<Link className="btn btn-primary" to="/projects">Go to Projects &amp; Tasks</Link>}
      >
        There is nothing at {pathname}. Check the address, or go back to your projects.
      </EmptyState>
    </section>
  );
}
