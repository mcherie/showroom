import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function TakeCardSkeleton() {
  return (
    <Card className="gap-0 py-0">
      <CardContent className="flex gap-3 p-3">
        {/* Vote buttons skeleton */}
        <div className="flex flex-col items-center gap-0.5">
          <Skeleton className="h-7 w-7 rounded" />
          <Skeleton className="h-3 w-5" />
          <Skeleton className="h-7 w-7 rounded" />
        </div>

        {/* Content skeleton */}
        <div className="flex flex-1 flex-col justify-center gap-1.5">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-3 w-16" />
        </div>
      </CardContent>
    </Card>
  );
}
