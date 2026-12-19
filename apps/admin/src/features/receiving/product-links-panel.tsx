import {
  getListProductLinksQueryKey,
  problemNotice,
  useGetStaffProduct,
  useListProductLinks,
  useMarkProductLinkNotCurrent,
  type ProductLink,
  type ProductVariantSummary,
} from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
  noticeTone,
} from "@solid-tech/ui/components/callout";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@solid-tech/ui/components/card";
import { toastNotice } from "@solid-tech/ui/components/sonner";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLinkIcon, Link2Icon, LockIcon, PlusIcon } from "lucide-react";
import { useMemo, useState } from "react";
import {
  formatChinaPlatform,
  formatVariantChoice,
  isHttpUrl,
} from "@/features/receiving/platform-labels";
import { ProductLinkSheet } from "@/features/receiving/product-link-sheet";
import { useStaffSession } from "@/lib/staff-session";
import { cn } from "@/lib/utils";

function formatLinkCounts(links: ProductLink[]): string {
  const currentCount = links.filter((link) => link.isCurrent).length;
  const oldCount = links.length - currentCount;
  if (links.length === 0) {
    return "Where we buy this product on Pinduoduo, Taobao or 1688.";
  }
  if (oldCount === 0) {
    return `${currentCount} current`;
  }
  return `${currentCount} current, ${oldCount} not current`;
}

export function ProductLinksPanel({ productId }: { productId: number }) {
  const { role } = useStaffSession();
  const isAdmin = role === "admin";
  const queryClient = useQueryClient();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [updatingLinkId, setUpdatingLinkId] = useState<number | null>(null);

  const productQuery = useGetStaffProduct(productId, {
    query: { enabled: isAdmin && Number.isFinite(productId) && productId > 0 },
  });

  const linksQuery = useListProductLinks(productId, {
    query: { enabled: isAdmin && productQuery.isSuccess },
  });

  const markNotCurrentMutation = useMarkProductLinkNotCurrent({
    mutation: {
      onMutate: ({ linkId }) => {
        setUpdatingLinkId(linkId);
      },
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListProductLinksQueryKey(productId) });
      },
      onError: (error) => {
        toastNotice(problemNotice(error));
      },
      onSettled: () => {
        setUpdatingLinkId(null);
      },
    },
  });

  const variantById = useMemo(() => {
    const map = new Map<number, ProductVariantSummary>();
    for (const variant of productQuery.data?.variants ?? []) {
      map.set(variant.id, variant);
    }
    return map;
  }, [productQuery.data?.variants]);

  if (!isAdmin || !productQuery.isSuccess) {
    return null;
  }

  const product = productQuery.data;
  const links = linksQuery.data?.items ?? [];

  return (
    <section aria-labelledby="product-links-heading" className="max-w-3xl">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-1">
            <CardTitle id="product-links-heading" className="flex items-center gap-2">
              <LockIcon className="size-4 text-ink-muted" strokeWidth={2} aria-hidden="true" />
              Product links
            </CardTitle>
            <p className="type-caption text-ink-muted">{formatLinkCounts(links)}</p>
          </div>
          <CardAction>
            <Button type="button" size="sm" onClick={() => setSheetOpen(true)}>
              <PlusIcon className="size-4" strokeWidth={2} aria-hidden="true" />
              Add link
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="p-0">
          {linksQuery.isPending && (
            <div className="px-5 py-6 type-body-sm text-ink-muted">Loading product links…</div>
          )}

          {linksQuery.isError && (
            <div className="px-5 py-5">
              {(() => {
                const notice = problemNotice(linksQuery.error);
                return (
                  <Callout tone={noticeTone(notice.kind)}>
                    <NoticeIcon kind={notice.kind} strokeWidth={2} />
                    <CalloutTitle>{notice.title}</CalloutTitle>
                    <CalloutDescription>{notice.description}</CalloutDescription>
                    <CalloutActions>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void linksQuery.refetch()}
                      >
                        Try again
                      </Button>
                    </CalloutActions>
                  </Callout>
                );
              })()}
            </div>
          )}

          {linksQuery.isSuccess && links.length === 0 && (
            <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
              <div className="flex size-14 items-center justify-center rounded-full bg-shelf text-ink-muted">
                <Link2Icon className="size-6" strokeWidth={2} aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1">
                <p className="type-label text-ink">No sourcing links yet</p>
                <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
                  Add the Pinduoduo, Taobao or 1688 store link so whoever orders next finds the
                  right store.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setSheetOpen(true)}
              >
                <PlusIcon className="size-4" strokeWidth={2} aria-hidden="true" />
                Add link
              </Button>
            </div>
          )}

          {linksQuery.isSuccess && links.length > 0 && (
            <ul className="divide-y divide-line">
              {links.map((link) => {
                const variant = link.variantId != null ? variantById.get(link.variantId) : null;
                const variantLabel =
                  link.variantId == null
                    ? null
                    : variant != null
                      ? formatVariantChoice(variant, product.variants.length)
                      : `Variant #${link.variantId}`;
                const clickable = isHttpUrl(link.url);

                return (
                  <li
                    key={link.id}
                    className={cn(
                      "flex flex-col gap-2 px-5 py-4 transition-control sm:flex-row sm:items-start sm:justify-between sm:gap-4",
                      !link.isCurrent && "bg-surface-sunken/50 text-ink-muted",
                    )}
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="neutral" plain>
                          {formatChinaPlatform(link.platform)}
                        </Badge>
                        <Badge tone={link.isCurrent ? "success" : "neutral"}>
                          {link.isCurrent ? "Current" : "Not current"}
                        </Badge>
                        {variantLabel && (
                          <span className="type-caption text-ink-muted">{variantLabel}</span>
                        )}
                      </div>

                      {clickable ? (
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={cn(
                            "inline-flex min-w-0 items-center gap-1 type-body-sm break-all underline-offset-4 hover:underline",
                            link.isCurrent ? "text-primary" : "text-ink-muted",
                          )}
                        >
                          <span className="line-clamp-2">{link.url}</span>
                          <ExternalLinkIcon
                            className="size-4 shrink-0"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        </a>
                      ) : (
                        <span className="type-body-sm break-all text-ink-muted">{link.url}</span>
                      )}

                      {link.note && (
                        <p className="type-caption text-pretty text-ink-muted">{link.note}</p>
                      )}
                    </div>

                    {link.isCurrent && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="shrink-0 self-start"
                        disabled={markNotCurrentMutation.isPending}
                        aria-busy={updatingLinkId === link.id}
                        onClick={() =>
                          markNotCurrentMutation.mutate({ productId, linkId: link.id })
                        }
                      >
                        {updatingLinkId === link.id ? "Updating…" : "Mark not current"}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>

        <CardFooter>
          <p className="type-caption text-ink-muted">
            Admin only. Replaced links stay as history and are never deleted.
          </p>
        </CardFooter>
      </Card>

      <ProductLinkSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        productId={productId}
        productName={product.name}
        variants={product.variants}
      />
    </section>
  );
}
