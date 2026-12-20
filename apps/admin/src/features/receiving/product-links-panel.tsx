import {
  getListProductLinksQueryKey,
  problemNotice,
  useGetStaffProduct,
  useListProductLinks,
  useMakeProductLinkCurrent,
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
import { ExternalLinkIcon, Link2Icon, PlusIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { MarkLinkNotCurrentDialog } from "@/features/receiving/mark-link-not-current-dialog";
import {
  formatChinaPlatform,
  formatDisplayUrl,
  formatLinkCaption,
  formatVariantChoice,
  isHttpUrl,
} from "@/features/receiving/platform-labels";
import { ProductLinkDialog } from "@/features/receiving/product-link-dialog";
import { useStaffSession } from "@/lib/staff-session";
import { cn } from "@/lib/utils";

export function ProductLinksPanel({ productId }: { productId: number }) {
  const { role } = useStaffSession();
  const isAdmin = role === "admin";
  const queryClient = useQueryClient();
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [markDialogOpen, setMarkDialogOpen] = useState(false);
  const [linkToMark, setLinkToMark] = useState<{ link: ProductLink; caption: string } | null>(null);
  const [restoringLinkId, setRestoringLinkId] = useState<number | null>(null);

  const productQuery = useGetStaffProduct(productId, {
    query: { enabled: isAdmin && Number.isFinite(productId) && productId > 0 },
  });

  const linksQuery = useListProductLinks(productId, {
    query: { enabled: isAdmin && productQuery.data != null },
  });

  const makeCurrentMutation = useMakeProductLinkCurrent({
    mutation: {
      onMutate: ({ linkId }) => {
        setRestoringLinkId(linkId);
      },
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListProductLinksQueryKey(productId) });
      },
      onError: (error) => {
        toastNotice(problemNotice(error));
      },
      onSettled: () => {
        setRestoringLinkId(null);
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

  if (!isAdmin || productQuery.data == null) {
    return null;
  }

  const product = productQuery.data;
  const hasLinksData = linksQuery.data != null;
  const links = linksQuery.data?.items ?? [];

  return (
    <section aria-labelledby="product-links-heading" className="max-w-3xl">
      <Card>
        <CardHeader>
          <CardTitle id="product-links-heading">Where we buy it</CardTitle>
          <CardAction>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setAddDialogOpen(true)}
            >
              <PlusIcon className="size-4" strokeWidth={2} aria-hidden="true" />
              Add link
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className="p-0">
          {!hasLinksData && linksQuery.isPending && (
            <div className="px-5 py-6 type-body-sm text-ink-muted">Loading product links…</div>
          )}

          {!hasLinksData && linksQuery.isError && (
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

          {hasLinksData && links.length === 0 && (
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
                onClick={() => setAddDialogOpen(true)}
              >
                <PlusIcon className="size-4" strokeWidth={2} aria-hidden="true" />
                Add link
              </Button>
            </div>
          )}

          {hasLinksData && links.length > 0 && (
            <ul className="divide-y divide-line">
              {links.map((link) => {
                const platformLabel = formatChinaPlatform(link.platform);
                const variant = link.variantId != null ? variantById.get(link.variantId) : null;
                const variantLabel =
                  link.variantId == null
                    ? null
                    : variant != null
                      ? formatVariantChoice(variant, product.variants.length)
                      : `Variant #${link.variantId}`;
                const displayUrl = formatDisplayUrl(link.url);
                const caption = formatLinkCaption(link, variantLabel);
                const clickable = isHttpUrl(link.url);

                return (
                  <li
                    key={link.id}
                    className={cn(
                      "flex flex-col gap-2 px-5 py-4 transition-control sm:flex-row sm:items-start sm:justify-between sm:gap-4",
                      !link.isCurrent && "bg-surface-sunken/50 text-ink-muted",
                    )}
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "type-label",
                            link.isCurrent ? "text-ink" : "text-ink-muted",
                          )}
                        >
                          {platformLabel}
                        </span>
                        <Badge tone={link.isCurrent ? "success" : "neutral"}>
                          {link.isCurrent ? "Current" : "Not current"}
                        </Badge>
                      </div>

                      <div className="min-w-0">
                        {clickable ? (
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={cn(
                              "type-body-sm break-all underline-offset-4 hover:underline",
                              link.isCurrent ? "text-primary" : "text-ink-muted",
                            )}
                          >
                            {displayUrl}
                            <ExternalLinkIcon
                              className="ml-1 inline size-4 align-text-bottom"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                          </a>
                        ) : (
                          <span className="type-body-sm break-all text-ink-muted">
                            {displayUrl}
                          </span>
                        )}
                      </div>

                      <p className="type-caption text-pretty wrap-break-word text-ink-muted">
                        {caption}
                      </p>
                    </div>

                    {link.isCurrent ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="shrink-0 self-start"
                        aria-label={`Mark the ${platformLabel} link not current`}
                        onClick={() => {
                          setLinkToMark({ link, caption });
                          setMarkDialogOpen(true);
                        }}
                      >
                        Mark not current
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="shrink-0 self-start"
                        disabled={makeCurrentMutation.isPending}
                        aria-busy={restoringLinkId === link.id}
                        aria-label={`Make the ${platformLabel} link current again`}
                        onClick={() => makeCurrentMutation.mutate({ productId, linkId: link.id })}
                      >
                        {restoringLinkId === link.id ? "Updating…" : "Make current again"}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>

        <CardFooter className="justify-start">
          <p className="type-caption text-pretty text-ink-muted">
            Pinduoduo, Taobao or 1688. When you switch stores, add the new link and mark the old one
            not current. Only admins see links.
          </p>
        </CardFooter>
      </Card>

      <ProductLinkDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        productId={productId}
        variants={product.variants}
      />

      <MarkLinkNotCurrentDialog
        open={markDialogOpen}
        link={linkToMark?.link ?? null}
        caption={linkToMark?.caption ?? ""}
        productId={productId}
        onOpenChange={setMarkDialogOpen}
      />
    </section>
  );
}
