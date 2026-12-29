'use client';
// A list with add, edit and delete, for the simple record types.
import { useState } from 'react';
import { api } from './api';
import { FormModal, PageHeader, Status, Table, useAction, useLoad, type Column, type FieldDef } from './ui';

export function CrudList<T extends { id: string }>({ title, path, noun, columns, fields, defaults, canCreate, canUpdate, canDelete, extra, hideTitle, onSaved, toInitial = (row) => row, toBody = (body) => body }: {
  title: string; path: string; noun: string; columns: Column<T>[]; fields: FieldDef[]; defaults: Partial<T>;
  canCreate: boolean; canUpdate: boolean; canDelete: boolean; hideTitle?: boolean;
  extra?: (row: T, reload: () => void) => React.ReactNode;
  onSaved?: () => void | Promise<void>;
  /** Translate between a stored record and the form, where the two differ. */
  toInitial?: (row: Partial<T>) => Record<string, any>;
  toBody?: (body: Record<string, any>) => Record<string, unknown>;
}) {
  const list = useLoad(() => api<T[]>(path), [path]);
  const [editing, setEditing] = useState<Partial<T> | null>(null);
  const { run } = useAction();
  const add = canCreate && <button className="btn btn-primary" onClick={() => setEditing(defaults)}>Add {noun}</button>;

  return (
    <>
      {hideTitle ? <div className="mb-3 flex justify-end">{add}</div> : <PageHeader title={title}>{add}</PageHeader>}
      <div className="panel">
        <Status error={list.error} loading={!list.data && list.loading}>
          <Table rows={list.data ?? []} empty={`No ${noun} added yet.`} columns={[
            ...columns,
            { header: '', cell: (row: T) => (
              <div className="flex justify-end gap-1">
                {extra?.(row, list.reload)}
                {canUpdate && <button className="btn btn-sm" onClick={() => setEditing(row)}>Edit</button>}
                {canDelete && <button className="btn btn-sm btn-danger" onClick={async () => {
                  if (!confirm(`Delete this ${noun}? Past bills keep their details.`)) return;
                  if (await run(() => api(`${path}/${row.id}`, { method: 'DELETE' }), 'Deleted')) void list.reload();
                }}>Delete</button>}
              </div>
            ) },
          ]} />
        </Status>
      </div>
      {editing && (
        <FormModal title={`${editing.id ? 'Edit' : 'Add'} ${noun}`} fields={fields} initial={toInitial(editing)} onClose={() => setEditing(null)}
          onSubmit={async (body) => {
            await api(editing.id ? `${path}/${editing.id}` : path, { method: editing.id ? 'PATCH' : 'POST', body: toBody(body) });
            await list.reload();
            await onSaved?.();
          }} />
      )}
    </>
  );
}
