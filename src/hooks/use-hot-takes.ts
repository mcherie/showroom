"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createTake,
  getTakes,
  getVotedTakes,
  type HotTake,
  type SortOption,
  type VoteDirection,
  voteTake,
} from "@/app/actions/hot-takes";

// Query keys for cache management
export const hotTakesKeys = {
  all: ["takes"] as const,
  list: (sort: SortOption) => [...hotTakesKeys.all, sort] as const,
  voted: (sessionId: string) => ["voted-takes", sessionId] as const,
};

/**
 * Hook to fetch hot takes with sorting
 */
export function useTakes(sort: SortOption = "new") {
  return useQuery({
    queryKey: hotTakesKeys.list(sort),
    queryFn: async () => {
      const result = await getTakes(sort);
      if (!result.success) {
        throw new Error(result.error);
      }
      return result.data;
    },
  });
}

/**
 * Hook to get which takes the user has voted on
 */
export function useVotedTakes(sessionId: string | null) {
  return useQuery({
    queryKey: hotTakesKeys.voted(sessionId ?? ""),
    queryFn: async () => {
      if (!sessionId) return {};
      const result = await getVotedTakes(sessionId);
      if (!result.success) {
        throw new Error(result.error);
      }
      return result.data;
    },
    enabled: !!sessionId,
  });
}

/**
 * Hook to create a new hot take
 * Invalidates the takes list on success
 */
export function useCreateTake() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      content,
      sessionId,
    }: {
      content: string;
      sessionId: string;
    }) => {
      const result = await createTake(content, sessionId);
      if (!result.success) {
        throw new Error(result.error);
      }
      return result.data;
    },
    onSuccess: () => {
      // Invalidate all takes lists to refetch
      queryClient.invalidateQueries({ queryKey: hotTakesKeys.all });
    },
  });
}

/**
 * Hook to vote on a take with optimistic updates
 * Shows immediate feedback while the server processes
 */
export function useVoteTake() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      takeId,
      direction,
      sessionId,
    }: {
      takeId: string;
      direction: VoteDirection;
      sessionId: string;
    }) => {
      const result = await voteTake(takeId, direction, sessionId);
      if (!result.success) {
        throw new Error(result.error);
      }
      return result.data;
    },
    onMutate: async ({ takeId, direction, sessionId }) => {
      // Cancel outgoing refetches to avoid overwriting optimistic update
      await queryClient.cancelQueries({ queryKey: hotTakesKeys.all });
      await queryClient.cancelQueries({
        queryKey: hotTakesKeys.voted(sessionId),
      });

      // Snapshot previous values
      const previousNew = queryClient.getQueryData<HotTake[]>(
        hotTakesKeys.list("new"),
      );
      const previousHot = queryClient.getQueryData<HotTake[]>(
        hotTakesKeys.list("hot"),
      );
      const previousVoted = queryClient.getQueryData<
        Record<string, VoteDirection>
      >(hotTakesKeys.voted(sessionId));

      // Optimistically update takes lists
      const scoreDelta = direction === "up" ? 1 : -1;
      const updateTakes = (takes: HotTake[] | undefined) =>
        takes?.map((take) =>
          take.id === takeId
            ? { ...take, score: take.score + scoreDelta }
            : take,
        );

      queryClient.setQueryData(hotTakesKeys.list("new"), updateTakes);
      queryClient.setQueryData(hotTakesKeys.list("hot"), updateTakes);

      // Optimistically update voted takes
      queryClient.setQueryData(hotTakesKeys.voted(sessionId), {
        ...previousVoted,
        [takeId]: direction,
      });

      return { previousNew, previousHot, previousVoted };
    },
    onError: (_err, { sessionId }, context) => {
      // Rollback to previous values on error
      if (context?.previousNew) {
        queryClient.setQueryData(hotTakesKeys.list("new"), context.previousNew);
      }
      if (context?.previousHot) {
        queryClient.setQueryData(hotTakesKeys.list("hot"), context.previousHot);
      }
      if (context?.previousVoted) {
        queryClient.setQueryData(
          hotTakesKeys.voted(sessionId),
          context.previousVoted,
        );
      }
    },
    onSettled: (_data, _error, { sessionId }) => {
      // Refetch to ensure server state
      queryClient.invalidateQueries({ queryKey: hotTakesKeys.all });
      queryClient.invalidateQueries({
        queryKey: hotTakesKeys.voted(sessionId),
      });
    },
  });
}
