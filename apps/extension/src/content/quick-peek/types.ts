import type {
  AuthorXRayReport,
  ExtractedAuthor,
  ExtractedTweet,
  InterceptionDecision,
  PostXRayReport,
} from '@keepxclean/shared';
import type {
  QuickPeekPhotoCacheEntry,
  QuickPeekVideoHandoff,
} from '../dom-controller';

export interface QuickPeekRequest {
  openSeq: number;
  cursorX: number;
  cursorY: number;
  tweet: ExtractedTweet;
  author: ExtractedAuthor;
  decision?: InterceptionDecision;
  xray?: AuthorXRayReport;
  postXRay: PostXRayReport;
  isSelf: boolean;
  isCollapsedBar: boolean;
  cachedAvatarUrl?: string;
  photoCache?: QuickPeekPhotoCacheEntry[];
  quotedPhotoCache?: QuickPeekPhotoCacheEntry[];
  videoHandoff?: QuickPeekVideoHandoff;
  videoHandoffs?: QuickPeekVideoHandoff[];
  quotedVideoHandoff?: QuickPeekVideoHandoff;
  quotedVideoHandoffs?: QuickPeekVideoHandoff[];
  savedScrollTop?: number;
}

export interface QuickPeekVideoCoordinator {
  stickyVideoId: string | null;
  stickySlotHeight: number;
  pipLarge: boolean;
  pipResizing: boolean;
  togglePipLarge: () => void;
  forwardWheelToBody: (deltaY: number) => void;
  registerVideo: (
    videoId: string,
    handle: {
      pause: () => void;
      getStageEl: () => HTMLElement | null;
      isPaused: () => boolean;
      toggleMute?: () => void;
      toggleFullscreen?: () => void;
      seekBy?: (deltaSec: number) => void;
    }
  ) => () => void;
  notifyVideoPlay: (videoId: string) => void;
  dismissStickyVideo: (videoId: string) => void;
  scrollToVideoSlot: (videoId: string) => void;
}
