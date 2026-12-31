import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-dark-surface text-dark-on-surface px-gutter-xl text-center gap-gutter-md">
      <h1 className="font-display text-display-md">Page not found</h1>
      <p className="text-body-md text-dark-on-surface-variant">
        This screen does not exist in Shop Bot.
      </p>
      <Link
        href="/dashboard"
        className="rounded-md bg-dark-primary-container px-gutter-lg py-gutter-sm text-label-lg text-dark-on-primary-container focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary"
      >
        Open dashboard
      </Link>
    </main>
  );
}
