import { Link } from 'react-router-dom';
import { ArrowLeft, BatteryCharging } from 'lucide-react';
import { PublicLayout } from '../../components/Layouts';
import { useAuth } from '../../contexts/AuthContext';

export default function NotFound() {
  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-2xl flex-col items-center px-4 py-24 text-center">
        <span className="rounded-2xl bg-brand-primary-50 p-4 text-brand-primary">
          <BatteryCharging size={30} />
        </span>
        <p className="mt-5 text-sm font-bold tracking-[0.2em] text-brand-primary uppercase">Error 404</p>
        <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-brand-deep">This route ran out of charge</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-brand-muted">
          The page you were looking for does not exist, moved, or belongs to a workspace that your account cannot access. Head back to familiar ground.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link to="/" className="btn btn-primary no-underline">
            <ArrowLeft size={15} /> Back to home
          </Link>
          <Link to="/login" className="btn btn-outline no-underline">
            Sign in to your dashboard
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}

export function DashboardNotFound() {
  const { homePath } = useAuth();
  return (
    <div className="card mx-auto my-12 flex max-w-xl flex-col items-center px-6 py-14 text-center">
      <span className="rounded-2xl bg-brand-primary-50 p-3.5 text-brand-primary">
        <BatteryCharging size={26} />
      </span>
      <p className="mt-4 text-xs font-bold tracking-[0.18em] text-brand-primary uppercase">Workspace 404</p>
      <h2 className="mt-2 text-2xl font-extrabold text-brand-deep">Page not found in this workspace</h2>
      <p className="mt-2 text-sm leading-relaxed text-brand-muted">
        Check the sidebar navigation or return to your dashboard overview.
      </p>
      <Link to={homePath()} className="btn btn-primary btn-sm mt-6 no-underline">
        <ArrowLeft size={14} /> Back to overview
      </Link>
    </div>
  );
}
