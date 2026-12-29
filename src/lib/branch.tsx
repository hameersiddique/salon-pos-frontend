'use client';
// Choosing the branch to work in. Sales, the cash drawer, expenses and stock always belong to one branch.
import { Store } from 'lucide-react';
import { useApp } from './app';

/** The branch menu at the top of the screen. Hidden for people who work at only one branch. */
export function BranchPicker() {
  const app = useApp();
  const branches = app.user?.branches ?? [];
  if (branches.length < 2) return null;
  return (
    <label className="flex items-center gap-2">
      <Store size={16} aria-hidden className="text-muted" />
      <span className="sr-only">Branch</span>
      <select className="input !w-auto !min-h-8 py-1 font-semibold" value={app.branch} onChange={(e) => app.setBranch(e.target.value)}>
        <option value="all">All branches</option>
        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}{b.active ? '' : ' (closed)'}</option>)}
      </select>
    </label>
  );
}

/**
 * Wraps a screen that records something in a branch. With "All branches" chosen it asks for one instead,
 * and a closed branch cannot take new work.
 */
export function NeedsBranch({ what, children }: { what: string; children: React.ReactNode }) {
  const app = useApp();
  const open = (app.user?.branches ?? []).filter((b) => b.active);
  const current = app.currentBranch;
  if (current?.active) return <>{children}</>;
  return (
    <div className="panel max-w-xl p-6">
      <h2 className="text-lg font-bold">{current ? `${current.name} is closed` : 'Choose a branch'}</h2>
      <p className="mt-1 text-muted">
        {open.length ? `${what} is recorded in one branch. Which branch are you at?` : 'None of your branches is open. Ask the administrator.'}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {open.map((b) => <button key={b.id} className="btn" onClick={() => app.setBranch(b.id)}>{b.name}</button>)}
      </div>
    </div>
  );
}

/** "Gulberg" when looking at one branch, otherwise nothing. For page titles. */
export function useBranchLabel() {
  const app = useApp();
  return (app.user?.branches.length ?? 0) > 1 ? (app.currentBranch?.name ?? 'All branches') : null;
}

/** Whether the salon (as far as this person can see) has more than one branch, so branch columns are worth showing. */
export function useManyBranches() {
  return (useApp().user?.branches.length ?? 0) > 1;
}
