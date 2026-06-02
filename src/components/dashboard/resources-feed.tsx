"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { ResourceType } from "@/lib/supabase/types";

export interface Resource {
  id: string;
  url: string;
  title: string;
  resource_type: ResourceType;
  created_at: string;
  submitted_by: string;
  submitter_name: string | null;
  vote_count: number;
  user_has_voted: boolean;
}

interface ResourcesFeedProps {
  initialResources: Resource[];
  cohortId: string;
  cycleId: string;
  currentUserId: string;
}

const TYPE_LABEL: Record<ResourceType, string> = {
  video:    "Video",
  article:  "Article",
  pdf_link: "PDF",
  other:    "Other",
};

export function ResourcesFeed({
  initialResources,
  cohortId,
  cycleId,
  currentUserId,
}: ResourcesFeedProps) {
  const [resources, setResources] = useState<Resource[]>(initialResources);
  // Map<resourceId, voteCount> for live vote count updates
  const voteCounts = useRef<Map<string, number>>(
    new Map(initialResources.map((r) => [r.id, r.vote_count]))
  );
  // Set of resource IDs the current user has voted on
  const [votedIds, setVotedIds] = useState<Set<string>>(
    new Set(initialResources.filter((r) => r.user_has_voted).map((r) => r.id))
  );

  const [showForm, setShowForm] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // ── Supabase Realtime subscription ─────────────────────────────────────
  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel(`resources:${cohortId}:${cycleId}`)
      // New resource submitted by any cohort member
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "study_resources",
          filter: `cohort_id=eq.${cohortId}`,
        },
        (payload) => {
          const newRow = payload.new as {
            id: string;
            url: string;
            title: string;
            resource_type: ResourceType;
            created_at: string;
            submitted_by: string;
          };
          // Only add if for the current cycle and not already in list (could be our own insert)
          if (newRow.submitted_by === currentUserId) return;
          setResources((prev) => {
            if (prev.some((r) => r.id === newRow.id)) return prev;
            const resource: Resource = {
              ...newRow,
              submitter_name: null,
              vote_count: 0,
              user_has_voted: false,
            };
            return [resource, ...prev];
          });
          voteCounts.current.set(newRow.id, 0);
        }
      )
      // Someone voted (INSERT on resource_votes)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "resource_votes",
        },
        (payload) => {
          const row = payload.new as { resource_id: string; user_id: string };
          const current = voteCounts.current.get(row.resource_id) ?? 0;
          voteCounts.current.set(row.resource_id, current + 1);
          setResources((prev) =>
            prev.map((r) =>
              r.id === row.resource_id ? { ...r, vote_count: current + 1 } : r
            )
          );
        }
      )
      // Someone un-voted (DELETE on resource_votes)
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "resource_votes",
        },
        (payload) => {
          const row = payload.old as { resource_id: string };
          const current = voteCounts.current.get(row.resource_id) ?? 1;
          const next = Math.max(0, current - 1);
          voteCounts.current.set(row.resource_id, next);
          setResources((prev) =>
            prev.map((r) =>
              r.id === row.resource_id ? { ...r, vote_count: next } : r
            )
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [cohortId, cycleId, currentUserId]);

  // ── Vote toggle ─────────────────────────────────────────────────────────
  async function toggleVote(resourceId: string) {
    const hasVoted = votedIds.has(resourceId);

    // Optimistic update
    setVotedIds((prev) => {
      const next = new Set(prev);
      hasVoted ? next.delete(resourceId) : next.add(resourceId);
      return next;
    });
    setResources((prev) =>
      prev.map((r) =>
        r.id === resourceId
          ? { ...r, vote_count: r.vote_count + (hasVoted ? -1 : 1) }
          : r
      )
    );

    const res = await fetch(`/api/resources/${resourceId}/vote`, { method: "POST" });
    if (!res.ok) {
      // Revert on error
      setVotedIds((prev) => {
        const next = new Set(prev);
        hasVoted ? next.add(resourceId) : next.delete(resourceId);
        return next;
      });
      setResources((prev) =>
        prev.map((r) =>
          r.id === resourceId
            ? { ...r, vote_count: r.vote_count + (hasVoted ? 1 : -1) }
            : r
        )
      );
    }
  }

  // ── Resource submission ─────────────────────────────────────────────────
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);

    try {
      new URL(urlInput); // validate URL
    } catch {
      setFormError("Please enter a valid URL (include https://)");
      setSubmitting(false);
      return;
    }

    const res = await fetch("/api/resources", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cohortId, cycleId, url: urlInput, title: titleInput }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({})) as { error?: string };
      setFormError(body.error ?? "Failed to submit resource");
      setSubmitting(false);
      return;
    }

    const newResource = await res.json() as {
      id: string; url: string; title: string;
      resource_type: ResourceType; created_at: string; submitted_by: string;
    };

    setResources((prev) => [
      {
        ...newResource,
        submitter_name: "You",
        vote_count: 0,
        user_has_voted: false,
      },
      ...prev,
    ]);
    voteCounts.current.set(newResource.id, 0);
    setUrlInput("");
    setTitleInput("");
    setShowForm(false);
    setSubmitting(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">Resources this week</h2>
        <Button size="sm" variant="outline" onClick={() => setShowForm((v) => !v)}>
          {showForm ? "Cancel" : "+ Share link"}
        </Button>
      </div>

      {/* Submission form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border bg-card p-4 space-y-3"
        >
          <div className="space-y-1.5">
            <label className="text-xs font-medium">URL</label>
            <input
              type="url"
              required
              placeholder="https://www.youtube.com/watch?v=..."
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              className="flex h-8 w-full rounded-md border border-input bg-background px-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Title</label>
            <input
              type="text"
              required
              maxLength={120}
              placeholder="e.g. Best RC strategy — CAT 2024"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              className="flex h-8 w-full rounded-md border border-input bg-background px-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
          {formError && <p className="text-xs text-destructive">{formError}</p>}
          <Button type="submit" size="sm" disabled={submitting} className="w-full">
            {submitting ? "Sharing…" : "Share with cohort"}
          </Button>
        </form>
      )}

      {/* Resource list */}
      {resources.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">
          No resources yet. Be the first to share something useful!
        </p>
      ) : (
        <div className="space-y-2">
          {resources.map((r) => (
            <div
              key={r.id}
              className="flex items-start gap-3 rounded-lg border bg-card p-3"
            >
              <button
                onClick={() => toggleVote(r.id)}
                className={`flex flex-col items-center shrink-0 pt-0.5 ${
                  votedIds.has(r.id)
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <svg
                  viewBox="0 0 16 16"
                  fill={votedIds.has(r.id) ? "currentColor" : "none"}
                  stroke="currentColor"
                  strokeWidth={1.5}
                  className="w-4 h-4"
                >
                  <path d="M8 2L14 12H2L8 2Z" strokeLinejoin="round" />
                </svg>
                <span className="text-xs font-medium tabular-nums leading-none mt-0.5">
                  {r.vote_count}
                </span>
              </button>

              <div className="flex-1 min-w-0 space-y-0.5">
                <a
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium hover:underline line-clamp-2 block"
                >
                  {r.title}
                </a>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline" className="text-xs py-0 h-4">
                    {TYPE_LABEL[r.resource_type]}
                  </Badge>
                  <span>
                    {r.submitter_name ?? "A member"} ·{" "}
                    {new Date(r.created_at).toLocaleDateString("en-IN", {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
