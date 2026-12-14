"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { SortOption, VoteDirection } from "@/app/actions/hot-takes";
import { NewTakeForm, SortToggle, TakesList } from "@/components/hot-takes";
import {
  useCreateTake,
  useTakes,
  useVotedTakes,
  useVoteTake,
} from "@/hooks/use-hot-takes";
import { useSessionId } from "@/hooks/use-session-id";

export default function Home() {
  const [sort, setSort] = useState<SortOption>("hot");
  const sessionId = useSessionId();

  const { data: takes, isLoading: isLoadingTakes } = useTakes(sort);
  const { data: votedTakes = {} } = useVotedTakes(sessionId);

  const createTakeMutation = useCreateTake();
  const voteTakeMutation = useVoteTake();

  const handleCreateTake = (content: string) => {
    if (!sessionId) {
      toast.error("Unable to create take. Please try again.");
      return;
    }

    createTakeMutation.mutate(
      { content, sessionId },
      {
        onSuccess: () => {
          toast.success("Your hot take has been posted!");
        },
        onError: (error) => {
          toast.error(error.message || "Failed to post take");
        },
      },
    );
  };

  const handleVote = (takeId: string, direction: VoteDirection) => {
    if (!sessionId) {
      toast.error("Unable to vote. Please try again.");
      return;
    }

    voteTakeMutation.mutate(
      { takeId, direction, sessionId },
      {
        onError: (error) => {
          toast.error(error.message || "Failed to vote");
        },
      },
    );
  };

  return (
    <div className="container mx-auto max-w-2xl py-6">
      {/* Header */}
      <div className="mb-6">
        <h1 className="mb-1 bg-gradient-to-r from-orange-500 to-pink-500 bg-clip-text font-extrabold text-3xl text-transparent">
          Hot Takes Board
        </h1>
        <p className="text-muted-foreground">
          Share your spiciest opinions. Keep it under 280 characters.
        </p>
      </div>

      {/* New take form */}
      <div className="mb-6 rounded-xl border border-border/50 bg-gradient-to-br from-card to-card/80 p-4 shadow-sm">
        <NewTakeForm
          onSubmit={handleCreateTake}
          isSubmitting={createTakeMutation.isPending}
        />
      </div>

      {/* Sort toggle */}
      <div className="mb-3">
        <SortToggle value={sort} onChange={setSort} />
      </div>

      {/* Takes list */}
      <TakesList
        takes={takes}
        votedTakes={votedTakes}
        isLoading={isLoadingTakes}
        sort={sort}
        onVote={handleVote}
        isVoting={voteTakeMutation.isPending}
      />

      {/* Demo note */}
      <p className="mt-6 text-center text-muted-foreground text-xs">
        A demo of TanStack Query patterns. Open DevTools (bottom-left) to
        observe cache behavior.
      </p>
    </div>
  );
}
