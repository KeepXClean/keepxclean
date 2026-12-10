import type {
  AuthorXRayReport,
  ExtractedAuthor,
  ExtractedTweet,
  InterceptionDecision,
  PostXRayReport,
} from '@keepxclean/shared';
import type {
  QuickPeekMediaTrigger,
  QuickPeekPhotoCacheEntry,
  QuickPeekVideoHandoff,
} from '../dom-controller';
import type { LightboxPhotoSlide } from '../QuickPeekLightbox';

export type QuickPeekReplyFilter = 'all' | 'top' | 'op' | 'media' | 'links';

export interface QuickPeekPhotoTheatreState {
  scopeKey: string;
  slides: LightboxPhotoSlide[];
  index: number;
  downloadPrefix?: string;
}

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
  mediaTrigger?: QuickPeekMediaTrigger;
  savedScrollTop?: number;
}

export interface QuickPeekVideoHandle {
  pause: () => void;
  getStageEl: () => HTMLElement | null;
  isPaused: () => boolean;
  isGif?: boolean;
  toggleMute?: () => void;
  toggleFullscreen?: () => void;
  seekBy?: (deltaSec: number) => void;
  seekTo?: (targetSec: number) => void;
  getDuration?: () => number;
  getAspectRatio?: () => number | undefined;
}

export interface QuickPeekVideoCoordinator {
  stickyVideoId: string | null;
  stickySlotHeight: number;
  stickyCompactPlaceholder: boolean;
  pipLarge: boolean;
  pipResizing: boolean;
  splitLayout: 'side' | 'stacked';
  togglePipLarge: () => void;
  enterVideoTheatre: (videoId: string) => void;
  reportMediaAspect: (aspect: number | undefined) => void;
  reportMediaDuration?: (videoId: string, durationSec: number) => void;
  onOsPipSourceChange?: (el: HTMLVideoElement, active: boolean) => void;
  forwardWheelToBody: (deltaY: number) => void;
  registerVideo: (
    videoId: string,
    handle: QuickPeekVideoHandle
  ) => () => void;
  notifyVideoPlay: (videoId: string) => void;
  dismissStickyVideo: (videoId: string) => void;
  scrollToVideoSlot: (videoId: string) => void;
}
