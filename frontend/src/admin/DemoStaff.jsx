import { Logo } from '../components/Logo';

// The demo has no backend, so there is no one to sign in to.
export default function DemoStaff() {
  const base = import.meta.env.BASE_URL;
  return <>
    <header><a className="brand" href={base}><Logo lang="en" /></a></header>
    <main className="admin"><section className="block card">
      <h1>Staff panel</h1>
      <p>Staff sign-in needs the full app with its backend, so it is not part of this demo.</p>
      <p>It has super admin, admin and staff roles with per-person access, add, edit and delete with an append-only history, hiding wrong CSB figures, and a day-by-day recording report.</p>
      <a className="primary" href={base}>Back to prices</a>
    </section></main>
  </>;
}
