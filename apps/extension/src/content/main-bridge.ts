import { getActiveErrors } from '../i18n/errors';
import { isExtensionContextValid } from '../services/client';
import type { NativeResult } from '../services/model';

const FORBIDDEN_BRIDGE_KEYS = new Set([
  'then',
  '__proto__',
  'constructor',
  'prototype',
]);

const ALLOWED_NATIVE_RESULT_KEYS = new Set([
  'requestId',
  'ok',
  'error',
  'code',
  'ids',
  'nextCursor',
  'viewerUid',
  'user',
  'aboutAccount',
  'quickPeekThread',
  'actionState',
]);

const ALLOWED_ACTION_STATE_KEYS = new Set([
  'kind',
  'tweetId',
  'action',
  'active',
  'targetUid',
  'following',
]);

const VALID_NATIVE_TWEET_ACTIONS = new Set([
  'favorite',
  'unfavorite',
  'bookmark',
  'unbookmark',
  'retweet',
  'unretweet',
]);

const ALLOWED_ABOUT_ACCOUNT_KEYS = new Set([
  'uid',
  'screenName',
  'basedIn',
  'createdCountry',
  'usernameChangeCount',
  'lastUsernameChangedAt',
  'verifiedSince',
  'verifiedSinceMs',
  'isDormantTakeoverSuspect',
  'fetchedAt',
]);

const ALLOWED_RESOLVED_USER_KEYS = new Set([
  'uid',
  'screenName',
  'name',
  'avatarUrl',
]);

export interface CloneSafeLimits {
  maxArrayLen?: number;
  maxObjectKeys?: number;
}

type CloneSafeInnerResult =
  | { ok: true; value: unknown }
  | { ok: false; intrinsic: boolean };

function cloneSafeMainPayloadInner(
  value: unknown,
  maxDepth: number,
  ancestors: WeakSet<object>,
  budget: { remaining: number; containers?: number },
  rejected: WeakSet<object>,
  revisits: WeakMap<object, number>,
  maxArrayLen: number,
  maxObjectKeys: number
): CloneSafeInnerResult {
  try {
    budget.remaining -= 1;
    if (budget.remaining < 0 || maxDepth < 0) {
      return { ok: false, intrinsic: false };
    }
    if (
      value === null ||
      value === undefined ||
      typeof value === 'boolean' ||
      typeof value === 'string'
    ) {
      return { ok: true, value };
    }
    if (typeof value === 'number') {
      return Number.isFinite(value)
        ? { ok: true, value }
        : { ok: false, intrinsic: true };
    }
    if (typeof value !== 'object') {
      return { ok: false, intrinsic: true };
    }
    if (rejected.has(value)) {
      return { ok: false, intrinsic: true };
    }
    if (budget.containers !== undefined) {
      budget.containers -= 1;
      if (budget.containers < 0) {
        return { ok: false, intrinsic: false };
      }
    }
    if (ancestors.has(value)) {
      return { ok: false, intrinsic: false };
    }
    const visits = (revisits.get(value) ?? 0) + 1;
    revisits.set(value, visits);
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype) {
        rejected.add(value);
        return { ok: false, intrinsic: true };
      }
      const lenDesc = Object.getOwnPropertyDescriptor(value, 'length');
      if (
        !lenDesc ||
        lenDesc.get !== undefined ||
        lenDesc.set !== undefined ||
        !('value' in lenDesc) ||
        typeof lenDesc.value !== 'number' ||
        !Number.isInteger(lenDesc.value) ||
        lenDesc.value < 0 ||
        lenDesc.value > maxArrayLen
      ) {
        rejected.add(value);
        return { ok: false, intrinsic: true };
      }
      const len = lenDesc.value;
      if ((len > 16 && visits > 8) || visits > 128) {
        return { ok: false, intrinsic: false };
      }
      if (len + 1 > budget.remaining) {
        budget.remaining = -1;
        return { ok: false, intrinsic: false };
      }
      const ownKeys = Reflect.ownKeys(value);
      budget.remaining -= ownKeys.length;
      if (
        ownKeys.length !== len + 1 ||
        ownKeys.some((k) => typeof k === 'symbol')
      ) {
        rejected.add(value);
        return { ok: false, intrinsic: true };
      }
      if (budget.remaining < 0) {
        return { ok: false, intrinsic: false };
      }
      ancestors.add(value);
      try {
        const out: unknown[] = [];
        for (let i = 0; i < len; i++) {
          const desc = Object.getOwnPropertyDescriptor(value, String(i));
          if (
            !desc ||
            desc.get !== undefined ||
            desc.set !== undefined ||
            !('value' in desc)
          ) {
            rejected.add(value);
            return { ok: false, intrinsic: true };
          }
          const child = cloneSafeMainPayloadInner(
            desc.value,
            maxDepth - 1,
            ancestors,
            budget,
            rejected,
            revisits,
            maxArrayLen,
            maxObjectKeys
          );
          if (!child.ok) {
            if (child.intrinsic) rejected.add(value);
            return child;
          }
          out.push(child.value);
        }
        return { ok: true, value: out };
      } finally {
        ancestors.delete(value);
      }
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      rejected.add(value);
      return { ok: false, intrinsic: true };
    }
    const ownKeys = Reflect.ownKeys(value);
    budget.remaining -= ownKeys.length;
    if (
      ownKeys.length > maxObjectKeys ||
      ownKeys.some((k) => typeof k === 'symbol') ||
      Object.prototype.toString.call(value) !== '[object Object]'
    ) {
      rejected.add(value);
      return { ok: false, intrinsic: true };
    }
    if ((ownKeys.length > 16 && visits > 8) || visits > 128) {
      return { ok: false, intrinsic: false };
    }
    if (budget.remaining < 0) {
      return { ok: false, intrinsic: false };
    }
    ancestors.add(value);
    try {
      const out: Record<string, unknown> = {};
      for (const rawKey of ownKeys) {
        const key = rawKey as string;
        if (FORBIDDEN_BRIDGE_KEYS.has(key)) {
          rejected.add(value);
          return { ok: false, intrinsic: true };
        }
        const desc = Object.getOwnPropertyDescriptor(value, key);
        if (
          !desc ||
          desc.get !== undefined ||
          desc.set !== undefined ||
          !('value' in desc)
        ) {
          rejected.add(value);
          return { ok: false, intrinsic: true };
        }
        const child = cloneSafeMainPayloadInner(
          desc.value,
          maxDepth - 1,
          ancestors,
          budget,
          rejected,
          revisits,
          maxArrayLen,
          maxObjectKeys
        );
        if (!child.ok) {
          if (child.intrinsic) rejected.add(value);
          return child;
        }
        out[key] = child.value;
      }
      return { ok: true, value: out };
    } finally {
      ancestors.delete(value);
    }
  } catch {
    if (value && typeof value === 'object') {
      try {
        rejected.add(value);
      } catch {
        // Ignore WeakSet error
      }
    }
    return { ok: false, intrinsic: true };
  }
}

export function cloneSafeMainPayload(
  value: unknown,
  maxDepth = 6,
  ancestors: WeakSet<object> = new WeakSet<object>(),
  budget: { remaining: number; containers?: number } = {
    remaining: 50_000,
    containers: 250,
  },
  rejected: WeakSet<object> = new WeakSet<object>(),
  revisits: WeakMap<object, number> = new WeakMap<object, number>(),
  limits: CloneSafeLimits = {}
): { ok: true; value: unknown } | { ok: false } {
  const maxArrayLen = limits.maxArrayLen ?? 20_000;
  const maxObjectKeys = limits.maxObjectKeys ?? 256;
  const res = cloneSafeMainPayloadInner(
    value,
    maxDepth,
    ancestors,
    budget,
    rejected,
    revisits,
    maxArrayLen,
    maxObjectKeys
  );
  return res.ok ? { ok: true, value: res.value } : { ok: false };
}

function readSafeEventDetail(
  event: Event
): { ok: true; value: unknown } | { ok: false } {
  try {
    if (!event || typeof event !== 'object') {
      return { ok: false };
    }
    if (Object.getOwnPropertySymbols(event).length !== 0) {
      return { ok: false };
    }
    if (
      !(event instanceof CustomEvent) ||
      Object.getPrototypeOf(event) !== CustomEvent.prototype
    ) {
      return { ok: false };
    }
    const detailDesc = Object.getOwnPropertyDescriptor(event, 'detail');
    if (detailDesc !== undefined) {
      if (
        detailDesc.get !== undefined ||
        detailDesc.set !== undefined ||
        !('value' in detailDesc)
      ) {
        return { ok: false };
      }
      return { ok: true, value: detailDesc.value };
    }
    if (
      typeof Object.getOwnPropertyDescriptor(CustomEvent.prototype, 'detail')
        ?.get !== 'function'
    ) {
      return { ok: false };
    }
    return { ok: true, value: event.detail };
  } catch {
    return { ok: false };
  }
}

function isValidNativeResultPayload(
  cleanData: Record<string, unknown>
): boolean {
  for (const key of Object.keys(cleanData)) {
    if (!ALLOWED_NATIVE_RESULT_KEYS.has(key)) return false;
  }
  if (
    typeof cleanData.requestId !== 'string' ||
    cleanData.requestId.length === 0 ||
    typeof cleanData.ok !== 'boolean'
  ) {
    return false;
  }
  if (cleanData.error !== undefined && typeof cleanData.error !== 'string') {
    return false;
  }
  if (cleanData.code !== undefined && typeof cleanData.code !== 'string') {
    return false;
  }
  if (
    cleanData.viewerUid !== undefined &&
    typeof cleanData.viewerUid !== 'string'
  ) {
    return false;
  }
  if (
    cleanData.nextCursor !== undefined &&
    typeof cleanData.nextCursor !== 'string'
  ) {
    return false;
  }
  if (
    cleanData.ids !== undefined &&
    (!Array.isArray(cleanData.ids) ||
      !cleanData.ids.every((item) => typeof item === 'string'))
  ) {
    return false;
  }
  if (cleanData.user !== undefined) {
    if (
      !cleanData.user ||
      typeof cleanData.user !== 'object' ||
      Array.isArray(cleanData.user)
    ) {
      return false;
    }
    const u = cleanData.user as Record<string, unknown>;
    for (const k of Object.keys(u)) {
      if (!ALLOWED_RESOLVED_USER_KEYS.has(k)) return false;
    }
    if (
      typeof u.uid !== 'string' ||
      typeof u.screenName !== 'string' ||
      (u.name !== undefined && typeof u.name !== 'string') ||
      (u.avatarUrl !== undefined && typeof u.avatarUrl !== 'string')
    ) {
      return false;
    }
  }
  if (cleanData.aboutAccount !== undefined) {
    if (
      !cleanData.aboutAccount ||
      typeof cleanData.aboutAccount !== 'object' ||
      Array.isArray(cleanData.aboutAccount)
    ) {
      return false;
    }
    const a = cleanData.aboutAccount as Record<string, unknown>;
    for (const k of Object.keys(a)) {
      if (!ALLOWED_ABOUT_ACCOUNT_KEYS.has(k)) return false;
    }
    if (
      typeof a.uid !== 'string' ||
      !/^\d{1,25}$/.test(a.uid) ||
      typeof a.screenName !== 'string' ||
      typeof a.fetchedAt !== 'number'
    ) {
      return false;
    }
  }
  if (cleanData.quickPeekThread !== undefined) {
    if (
      !cleanData.quickPeekThread ||
      typeof cleanData.quickPeekThread !== 'object' ||
      Array.isArray(cleanData.quickPeekThread)
    ) {
      return false;
    }
    const qt = cleanData.quickPeekThread as Record<string, unknown>;
    if (
      typeof qt.focalTweetId !== 'string' ||
      !/^\d{1,30}$/.test(qt.focalTweetId) ||
      (qt.ancestorChain !== undefined && !Array.isArray(qt.ancestorChain)) ||
      !Array.isArray(qt.selfThread) ||
      !Array.isArray(qt.cleanReplies) ||
      !Array.isArray(qt.hiddenReplies) ||
      typeof qt.totalHiddenCount !== 'number' ||
      typeof qt.fetchedAt !== 'number'
    ) {
      return false;
    }
  }
  if (cleanData.actionState !== undefined) {
    if (
      !cleanData.actionState ||
      typeof cleanData.actionState !== 'object' ||
      Array.isArray(cleanData.actionState)
    ) {
      return false;
    }
    const asObj = cleanData.actionState as Record<string, unknown>;
    for (const k of Object.keys(asObj)) {
      if (!ALLOWED_ACTION_STATE_KEYS.has(k)) return false;
    }
    if (asObj.kind === 'tweet') {
      if (
        typeof asObj.tweetId !== 'string' ||
        !/^\d{1,30}$/.test(asObj.tweetId) ||
        typeof asObj.action !== 'string' ||
        !VALID_NATIVE_TWEET_ACTIONS.has(asObj.action) ||
        typeof asObj.active !== 'boolean'
      ) {
        return false;
      }
    } else if (asObj.kind === 'follow') {
      if (
        typeof asObj.targetUid !== 'string' ||
        !/^\d{1,25}$/.test(asObj.targetUid) ||
        typeof asObj.following !== 'boolean'
      ) {
        return false;
      }
    } else {
      return false;
    }
  }
  return true;
}

export function createMainBridge() {
  const runtimeId = (() => {
    try {
      return typeof chrome !== 'undefined' ? chrome.runtime?.id : undefined;
    } catch {
      return undefined;
    }
  })();
  const pending = new Map<
    string,
    {
      resolve: (result: NativeResult) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  const result = (event: Event) => {
    try {
      const detail = readSafeEventDetail(event);
      if (!detail.ok) return;
      const cloned = cloneSafeMainPayload(detail.value, 10, undefined, {
        remaining: 180_000,
        containers: 4_500,
      });
      if (
        !cloned.ok ||
        !cloned.value ||
        typeof cloned.value !== 'object' ||
        Array.isArray(cloned.value)
      ) {
        return;
      }
      const cleanData = cloned.value as Record<string, unknown>;
      if (!isValidNativeResultPayload(cleanData)) {
        return;
      }
      const requestId = cleanData.requestId as string;
      const item = pending.get(requestId);
      if (!item) return;
      pending.delete(requestId);
      clearTimeout(item.timer);
      item.resolve(cleanData as unknown as NativeResult);
    } catch {
      // Ignore untrusted MAIN-world event errors
    }
  };
  window.addEventListener('KXC_MAIN_RESULT', result);
  const request = (action: string, params: Record<string, unknown> = {}) =>
    new Promise<NativeResult>((resolve) => {
      const requestId = crypto.randomUUID();
      const timer = setTimeout(() => {
        pending.delete(requestId);
        resolve({
          ok: false,
          error: getActiveErrors().pageUnresponsive,
          code: 'TIMEOUT',
        });
      }, 18000);
      pending.set(requestId, { resolve, timer });
      window.dispatchEvent(
        new CustomEvent('KXC_MAIN_COMMAND', {
          detail: { ...params, command: action, requestId },
        })
      );
    });
  const listener = (
    message: Record<string, unknown>,
    sender: chrome.runtime.MessageSender,
    respond: (result: NativeResult) => void
  ) => {
    if (
      !isExtensionContextValid() ||
      !runtimeId ||
      sender.id !== runtimeId ||
      message.type !== 'KXC_NATIVE_BRIDGE' ||
      typeof message.action !== 'string'
    )
      return false;
    if (
      ![
        'GET_VIEWER',
        'NATIVE_BLOCK_USER',
        'NATIVE_MUTE_USER',
        'FETCH_EXISTING_BLOCKS',
        'FETCH_EXISTING_MUTES',
        'RESOLVE_USER_HANDLE',
      ].includes(message.action)
    )
      return false;
    void request(message.action, {
      targetUid: message.targetUid,
      expectedViewer: message.expectedViewer,
      cursor: message.cursor,
      screenName: message.screenName,
    })
      .then(respond)
      .catch((error) =>
        respond({
          ok: false,
          error: error instanceof Error ? error.message : String(error),
          code: 'UNCONFIRMED',
        })
      );
    return true;
  };
  try {
    if (isExtensionContextValid()) {
      chrome.runtime.onMessage.addListener(listener);
    }
  } catch {
    // Ignore if context already invalidated
  }
  return {
    request,
    dispose() {
      window.removeEventListener('KXC_MAIN_RESULT', result);
      try {
        if (isExtensionContextValid()) {
          chrome.runtime.onMessage.removeListener(listener);
        }
      } catch {
        // Ignore removeListener error after extension context invalidation
      }
      const closedMsg = getActiveErrors().pageClosed;
      for (const item of pending.values()) {
        clearTimeout(item.timer);
        item.resolve({ ok: false, error: closedMsg, code: 'UNCONFIRMED' });
      }
      pending.clear();
    },
  };
}
