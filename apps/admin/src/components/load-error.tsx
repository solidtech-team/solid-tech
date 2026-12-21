import { problemNotice } from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
  noticeTone,
} from "@solid-tech/ui/components/callout";

/**
 * Data that couldn't load. With `isStale` what the last good load gave is still on screen,
 * so the message also says it may be out of date.
 */
export function LoadError({
  error,
  isStale,
  isRetrying,
  onRetry,
}: {
  error: unknown;
  isStale: boolean;
  isRetrying: boolean;
  onRetry: () => void;
}) {
  const notice = problemNotice(error);
  return (
    <div className="p-4 md:p-5">
      <Callout tone={noticeTone(notice.kind)}>
        <NoticeIcon kind={notice.kind} strokeWidth={2} />
        <CalloutTitle>{notice.title}</CalloutTitle>
        <CalloutDescription>
          {notice.description}
          {isStale && " What you see may be out of date."}
        </CalloutDescription>
        <CalloutActions>
          {/* Stays focusable while it retries, so a keyboard user keeps their place. */}
          <Button
            variant="secondary"
            size="sm"
            disabled={isRetrying}
            focusableWhenDisabled
            onClick={onRetry}
          >
            {isRetrying ? "Trying again…" : "Try again"}
          </Button>
        </CalloutActions>
      </Callout>
    </div>
  );
}
