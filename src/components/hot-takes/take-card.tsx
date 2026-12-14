"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import type { HotTake, VoteDirection } from "@/app/actions/hot-takes";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/style-utils";

interface TakeCardProps {
  take: HotTake;
  votedDirection?: VoteDirection;
  onVote: (direction: VoteDirection) => void;
  isVoting?: boolean;
}

function formatRelativeTime(timestamp: number): string {
  const now = Date.now();
  const diff = now - timestamp;

  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `${days}d ago`;
  if (hours > 0) return `${hours}h ago`;
  if (minutes > 0) return `${minutes}m ago`;
  return "just now";
}

export function TakeCard({
  take,
  votedDirection,
  onVote,
  isVoting,
}: TakeCardProps) {
  const hasVoted = !!votedDirection;

  return (
    <Card className="gap-0 py-0 transition-shadow hover:shadow-md">
      <CardContent className="flex gap-3 p-3">
        {/* Vote buttons */}
        <div className="flex flex-col items-center">
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              "h-7 w-7",
              votedDirection === "up" && "text-orange-500",
            )}
            onClick={() => onVote("up")}
            disabled={hasVoted || isVoting}
            aria-label="Upvote"
          >
            <ChevronUp className="h-4 w-4" />
          </Button>
          <span
            className={cn(
              "min-w-[2ch] text-center font-semibold text-xs tabular-nums",
              take.score > 0 && "text-orange-500",
              take.score < 0 && "text-blue-500",
            )}
          >
            {take.score}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              "h-7 w-7",
              votedDirection === "down" && "text-blue-500",
            )}
            onClick={() => onVote("down")}
            disabled={hasVoted || isVoting}
            aria-label="Downvote"
          >
            <ChevronDown className="h-4 w-4" />
          </Button>
        </div>

        {/* Content */}
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
          <p className="whitespace-pre-wrap break-words text-sm leading-snug">
            {take.content}
          </p>
          <span className="text-muted-foreground text-xs">
            {formatRelativeTime(take.createdAt)}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
