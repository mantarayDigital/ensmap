'use client';

import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';

export function AddEdgeForm() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const addEdge = useMutation(api.edges.addEdge);
  const removeEdge = useMutation(api.edges.removeEdge);
  const edges = useQuery(api.edges.listAll);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!from.trim() || !to.trim()) return;
    setLoading(true);
    try {
      await addEdge({ fromEns: from.trim(), toEns: to.trim() });
      setFrom('');
      setTo('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add connection');
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = async (id: Id<'edges'>) => {
    try {
      await removeEdge({ id });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to remove connection');
    }
  };

  return (
    <div className="mt-6">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-text-secondary mb-4">
        Manage Connections
      </h2>

      <form onSubmit={handleAdd} className="flex items-center gap-3 mb-4 max-sm:flex-col">
        <input
          type="text"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          placeholder="vitalik"
          className="flex-1 h-10 px-3 bg-bg-card border border-border rounded-lg text-sm text-text-primary outline-none focus:border-text-secondary transition-colors placeholder:text-text-secondary max-sm:w-full"
        />
        <span className="text-text-secondary text-sm shrink-0">→</span>
        <input
          type="text"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          placeholder="balajis"
          className="flex-1 h-10 px-3 bg-bg-card border border-border rounded-lg text-sm text-text-primary outline-none focus:border-text-secondary transition-colors placeholder:text-text-secondary max-sm:w-full"
        />
        <button
          type="submit"
          disabled={loading || !from.trim() || !to.trim()}
          className="h-10 px-5 bg-text-primary text-bg-primary text-sm font-semibold rounded-lg hover:bg-gray-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
        >
          {loading ? 'Adding...' : 'Add'}
        </button>
      </form>

      {error && (
        <p className="text-error text-sm mb-4">{error}</p>
      )}

      {edges && edges.length > 0 && (
        <div className="bg-bg-card border border-border rounded-lg divide-y divide-border max-h-[240px] overflow-y-auto">
          {edges.map((edge) => (
            <div key={edge._id} className="flex items-center justify-between px-4 py-2.5 text-sm">
              <span className="text-text-primary">
                {edge.fromEns} <span className="text-text-secondary mx-1">→</span> {edge.toEns}
              </span>
              <button
                onClick={() => handleRemove(edge._id)}
                className="text-text-secondary hover:text-error transition-colors text-lg leading-none cursor-pointer"
                aria-label={`Remove ${edge.fromEns} to ${edge.toEns}`}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
