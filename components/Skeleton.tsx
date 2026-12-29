import { SITE_ICON_SIZES, siteIconRadius } from '@/lib/site-icon'

/** Skeleton tile shaped like SourceIcon so placeholders never jump. */
export function SkeletonTile({ size = SITE_ICON_SIZES.row }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="block shrink-0 bg-white/[0.06]"
      style={{ width: size, height: size, borderRadius: siteIconRadius(size) }}
    />
  )
}

/** Matches the 150×146 shelf card on Home. */
export function ShelfCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="card flex h-[146px] w-[150px] shrink-0 animate-pulse flex-col rounded-2xl p-3"
    >
      <SkeletonTile size={SITE_ICON_SIZES.row} />
      <span className="mt-3 block h-3 w-4/5 rounded-full bg-white/[0.08]" />
      <span className="mt-2 block h-3 w-3/5 rounded-full bg-white/[0.08]" />
      <span className="mt-auto block h-2 w-1/2 rounded-full bg-white/[0.05]" />
    </div>
  )
}

/** Matches the 68px Vault list / IPTV channel row (icon + two lines). */
export function ListRowSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="card flex min-h-[68px] animate-pulse items-center gap-3 rounded-2xl py-2.5 pl-3 pr-12"
    >
      <SkeletonTile size={SITE_ICON_SIZES.row} />
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="block h-3 w-2/3 rounded-full bg-white/[0.08]" />
        <span className="block h-2 w-2/5 rounded-full bg-white/[0.05]" />
      </span>
    </div>
  )
}

/** Matches the Vault grid card (44px tile, two-line title, domain, footer chips). */
export function GridCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="card flex h-full min-h-[152px] animate-pulse flex-col rounded-2xl p-3.5"
    >
      <div className="flex items-start gap-3">
        <SkeletonTile size={SITE_ICON_SIZES.card} />
        <span className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
          <span className="block h-3 w-4/5 rounded-full bg-white/[0.08]" />
          <span className="block h-3 w-3/5 rounded-full bg-white/[0.08]" />
        </span>
      </div>
      <span className="mt-3 block h-2 w-1/2 rounded-full bg-white/[0.05]" />
      <span className="mt-2.5 block h-2 w-2/5 rounded-full bg-white/[0.04]" />
      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
        <span className="block h-4 w-10 rounded-md bg-white/[0.05]" />
        <span className="block h-4 w-8 rounded-md bg-white/[0.04]" />
      </div>
    </div>
  )
}
