"use client";

import { toast } from "sonner";
import type {
  HotTake,
  SortOption,
  VoteDirection,
} from "@/app/actions/hot-takes";
import { TakeCard } from "./take-card";
import { TakeCardSkeleton } from "./take-card-skeleton";

interface TakesListProps {
  takes: HotTake[] | undefined;
  votedTakes: Record<string, VoteDirection>;
  isLoading: boolean;
  sort: SortOption;
  onVote: (takeId: string, direction: VoteDirection) => void;
  isVoting: boolean;
}

export function TakesList({
  takes,
  votedTakes,
  isLoading,
  sort,
  onVote,
  isVoting,
}: TakesListProps) {
  if (isLoading) {
    return (
      <div className="space-y-2">
        <TakeCardSkeleton key={`skeleton-${sort}-1`} />
        <TakeCardSkeleton key={`skeleton-${sort}-2`} />
        <TakeCardSkeleton key={`skeleton-${sort}-3`} />
        <TakeCardSkeleton key={`skeleton-${sort}-4`} />
        <TakeCardSkeleton key={`skeleton-${sort}-5`} />
      </div>
    );
  }

  if (!takes || takes.length === 0) {
    return (
      <div className="rounded-xl border border-muted-foreground/30 border-dashed p-6 text-center">
        <p className="text-muted-foreground">
          No takes yet. Be the first to share your hot take!
        </p>
      </div>
    );
  }

  const handleVote = (takeId: string, direction: VoteDirection) => {
    if (votedTakes[takeId]) {
      toast.error("You've already voted on this take");
      return;
    }
    onVote(takeId, direction);
  };

  return (
    <div className="space-y-2">
      {takes.map((take) => (
        <TakeCard
          key={take.id}
          take={take}
          votedDirection={votedTakes[take.id]}
          onVote={(direction) => handleVote(take.id, direction)}
          isVoting={isVoting}
        />
      ))}
    </div>
  );
}
