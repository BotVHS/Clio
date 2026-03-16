interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = "" }: SkeletonProps) {
  return (
    <div className={`animate-pulse bg-border rounded-small ${className}`} />
  );
}

export function CardSkeleton() {
  return (
    <div className="bg-surface border border-border rounded-card p-16 space-y-12">
      <div className="flex items-center gap-8">
        <Skeleton className="w-[60px] h-[20px] rounded-pill" />
        <Skeleton className="w-[80px] h-[16px]" />
      </div>
      <Skeleton className="w-full h-[20px]" />
      <Skeleton className="w-3/4 h-[16px]" />
    </div>
  );
}
