const MAX_DHASH_CACHE = 600;
const dhashCache = new Map<string, string>();
const inflight = new Map<string, Promise<string | undefined>>();

export function normalizeTwimgThumbnailUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  if (!rawUrl.startsWith('https://pbs.twimg.com/')) return undefined;
  return rawUrl.replace(/_(?:bigger|400x400|200x200|x96)\./, '_normal.');
}

export function getCachedAvatarDhash(rawUrl?: string): string | undefined {
  const url = normalizeTwimgThumbnailUrl(rawUrl);
  if (!url) return undefined;
  return dhashCache.get(url);
}

export function computeAvatarDhash(
  rawUrl?: string
): Promise<string | undefined> {
  const url = normalizeTwimgThumbnailUrl(rawUrl);
  if (!url) return Promise.resolve(undefined);
  const cached = dhashCache.get(url);
  if (cached) return Promise.resolve(cached);
  const existing = inflight.get(url);
  if (existing) return existing;

  if (
    typeof Image === 'undefined' ||
    (typeof OffscreenCanvas === 'undefined' &&
      (typeof document === 'undefined' ||
        typeof document.createElement !== 'function'))
  ) {
    return Promise.resolve(undefined);
  }

  const job = new Promise<string | undefined>((resolve) => {
    let settled = false;
    let imgRef: HTMLImageElement | null = null;
    const detachImg = () => {
      if (!imgRef) return;
      imgRef.onload = null;
      imgRef.onerror = null;
      imgRef.src = '';
      imgRef = null;
    };
    const finish = (hash: string | null) => {
      if (settled) return;
      settled = true;
      inflight.delete(url);
      if (hash) {
        if (dhashCache.size >= MAX_DHASH_CACHE) {
          const oldest = dhashCache.keys().next().value;
          if (oldest !== undefined) dhashCache.delete(oldest);
        }
        dhashCache.set(url, hash);
      }
      resolve(hash ?? undefined);
    };

    const timer = setTimeout(() => {
      detachImg();
      finish(null);
    }, 4000);
    try {
      const img = new Image();
      imgRef = img;
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        clearTimeout(timer);
        try {
          let ctx:
            | CanvasRenderingContext2D
            | OffscreenCanvasRenderingContext2D
            | null = null;
          if (typeof OffscreenCanvas !== 'undefined') {
            ctx = new OffscreenCanvas(9, 8).getContext('2d');
          } else {
            const canvas = document.createElement('canvas');
            canvas.width = 9;
            canvas.height = 8;
            ctx = canvas.getContext('2d');
          }
          if (!ctx) {
            detachImg();
            finish(null);
            return;
          }
          ctx.drawImage(img, 0, 0, 9, 8);
          const pixels = ctx.getImageData(0, 0, 9, 8).data;
          let hex = '';
          let nibble = 0;
          let bitCount = 0;
          for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
              const iLeft = (y * 9 + x) * 4;
              const iRight = (y * 9 + x + 1) * 4;
              const lumLeft =
                pixels[iLeft]! * 0.299 +
                pixels[iLeft + 1]! * 0.587 +
                pixels[iLeft + 2]! * 0.114;
              const lumRight =
                pixels[iRight]! * 0.299 +
                pixels[iRight + 1]! * 0.587 +
                pixels[iRight + 2]! * 0.114;
              nibble = (nibble << 1) | (lumLeft > lumRight ? 1 : 0);
              bitCount++;
              if (bitCount === 4) {
                hex += nibble.toString(16);
                nibble = 0;
                bitCount = 0;
              }
            }
          }
          detachImg();
          finish(hex.length === 16 ? hex : null);
        } catch {
          detachImg();
          finish(null);
        }
      };
      img.onerror = () => {
        clearTimeout(timer);
        detachImg();
        finish(null);
      };
      img.src = url;
    } catch {
      clearTimeout(timer);
      detachImg();
      finish(null);
    }
  });

  inflight.set(url, job);
  return job;
}
