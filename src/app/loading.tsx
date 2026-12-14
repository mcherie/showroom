import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="container mx-auto max-w-5xl space-y-3 py-8">
      <Skeleton className="h-9 w-52" />
      <Skeleton className="h-5 w-80" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
