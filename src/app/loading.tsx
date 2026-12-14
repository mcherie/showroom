import { TakeCardSkeleton } from "@/components/hot-takes/take-card-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="container mx-auto max-w-2xl py-6">
      {/* Header skeleton */}
      <div className="mb-6">
        <Skeleton className="mb-1 h-9 w-52" />
        <Skeleton className="h-5 w-80" />
      </div>

      {/* Form skeleton */}
      <div className="mb-6 rounded-xl border border-border/50 bg-card p-4 shadow-sm">
        <Skeleton className="mb-3 h-[80px] w-full rounded-lg" />
        <div className="flex justify-end">
          <Skeleton className="h-9 w-24 rounded-md" />
        </div>
      </div>

      {/* Sort toggle skeleton */}
      <div className="mb-3">
        <Skeleton className="h-9 w-32 rounded-lg" />
      </div>

      {/* Takes list skeleton */}
      <div className="space-y-2">
        <TakeCardSkeleton key="skeleton-1" />
        <TakeCardSkeleton key="skeleton-2" />
        <TakeCardSkeleton key="skeleton-3" />
        <TakeCardSkeleton key="skeleton-4" />
        <TakeCardSkeleton key="skeleton-5" />
      </div>
    </div>
  );
}
