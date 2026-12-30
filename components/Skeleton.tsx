import { SITE_ICON_SIZES, siteIconRadius } from '@/lib/site-icon'

/** Skeleton tile shaped like SourceIcon so placeholders never jump. */
export function SkeletonTile({ size = SITE_ICON_SIZES.row }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="skeleton block shrink-0"
      style={{ width: size, height: size, borderRadius: siteIconRadius(size) }}
    />
  )
}

/** Matches the 2:3 poster card on the Home shelves (cover + title + meta). */
export function ShelfCardSkeleton() {
  return (
    <div aria-hidden="true" className="w-[132px] shrink-0 md:w-[156px]">
      <div className="skeleton aspect-[2/3] w-full rounded-[18px]" />
      <div className="mt-2.5 space-y-1.5 px-0.5">
        <span className="skeleton block h-3 w-4/5 rounded-full" />
        <span className="skeleton block h-2 w-1/2 rounded-full" />
      </div>
    </div>
  )
}

/** Matches the glass list row (icon tile + two lines) in the Library and IPTV. */
export function ListRowSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex min-h-[68px] items-center gap-3 rounded-[20px] border border-white/[0.06] bg-white/[0.02] py-2.5 pl-3 pr-12"
    >
      <SkeletonTile size={SITE_ICON_SIZES.row} />
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="skeleton block h-3 w-2/3 rounded-full" />
        <span className="skeleton block h-2 w-2/5 rounded-full" />
      </span>
    </div>
  )
}

/** Matches the 2:3 poster card in the Library grid. */
export function GridCardSkeleton() {
  return (
    <div aria-hidden="true" className="h-full">
      <div className="skeleton aspect-[2/3] w-full rounded-[16px]" />
      <div className="mt-2 space-y-1.5 px-0.5">
        <span className="skeleton block h-3 w-4/5 rounded-full" />
        <span className="skeleton block h-2 w-1/2 rounded-full" />
      </div>
    </div>
  )
}
