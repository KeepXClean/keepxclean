import type { Page } from 'playwright-core';
import { assert, buildMockHomeTimelinePayload } from './v020-helpers';

export function buildMockV090RichTimelinePayload() {
  const nowIso = new Date(Date.now() - 20 * 60_000).toUTCString();
  const base = buildMockHomeTimelinePayload([]);
  const entries = [
    {
      entryId: 'tweet-99001',
      sortIndex: '100',
      content: {
        entryType: 'TimelineTimelineItem',
        itemContent: {
          itemType: 'TimelineTweet',
          tweet_results: {
            result: {
              __typename: 'Tweet',
              rest_id: '99001',
              views: { count: '42000', state: 'EnabledWithCount' },
              birdwatch_pivot: {
                shorttitle: 'Readers added context',
                subtitle: {
                  text: 'Community Note verified in real Chromium E2E.',
                  entities: [
                    {
                      fromIndex: 0,
                      toIndex: 14,
                      ref: { url: 'https://keepxclean.com/privacy/' },
                    },
                  ],
                },
              },
              card: {
                legacy: {
                  name: 'poll2choice_text_only',
                  binding_values: [
                    { key: 'choice1_label', value: { string_value: 'Quick Peek' } },
                    { key: 'choice1_count', value: { string_value: '75' } },
                    { key: 'choice2_label', value: { string_value: 'Classic Tab' } },
                    { key: 'choice2_count', value: { string_value: '25' } },
                    { key: 'counts_are_final', value: { boolean_value: true } },
                  ],
                },
              },
              core: {
                user_results: {
                  result: {
                    __typename: 'User',
                    rest_id: '8800901',
                    is_blue_verified: true,
                    legacy: {
                      screen_name: 'v09_cockpit_a',
                      name: 'Cockpit Author A',
                      description: 'Local-first browser tooling',
                      created_at: 'Mon Jan 01 00:00:00 +0000 2020',
                      followers_count: 1500,
                      friends_count: 200,
                      statuses_count: 300,
                    },
                  },
                },
              },
              legacy: {
                id_str: '99001',
                full_text: 'Testing Quick Peek 2.5 Community Note, Poll & J/K stepping!',
                created_at: nowIso,
                lang: 'en',
                reply_count: 3,
                favorite_count: 220,
                bookmark_count: 140,
                retweet_count: 18,
                entities: {
                  urls: [],
                  hashtags: [],
                  symbols: [],
                },
              },
            },
          },
        },
      },
    },
    {
      entryId: 'tweet-99002',
      sortIndex: '99',
      content: {
        entryType: 'TimelineTimelineItem',
        itemContent: {
          itemType: 'TimelineTweet',
          tweet_results: {
            result: {
              __typename: 'Tweet',
              rest_id: '99002',
              views: { count: '1200', state: 'EnabledWithCount' },
              core: {
                user_results: {
                  result: {
                    __typename: 'User',
                    rest_id: '8800902',
                    is_blue_verified: false,
                    legacy: {
                      screen_name: 'v09_cockpit_b',
                      name: 'Cockpit Author B',
                      description: 'Second clean post for J/K stepping',
                      created_at: 'Mon Jan 01 00:00:00 +0000 2020',
                      followers_count: 3200,
                      friends_count: 300,
                      statuses_count: 450,
                    },
                  },
                },
              },
              legacy: {
                id_str: '99002',
                full_text: 'Second clean timeline post reached via J shortcut!',
                created_at: nowIso,
                lang: 'en',
                reply_count: 1,
                favorite_count: 12,
                bookmark_count: 2,
                retweet_count: 0,
                entities: {
                  urls: [],
                  hashtags: [],
                  symbols: [],
                },
              },
            },
          },
        },
      },
    },
  ];
  base.data.home.home_timeline_urt.instructions[0].entries = entries;
  return base;
}

export function buildMockV090HomeHtml(): string {
  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Home / X</title></head>
  <body>
    <header>
      <nav aria-label="Primary">
        <a href="/home">Home</a>
        <a href="/i/grok">Grok</a>
        <a href="/i/premium_sign_up">Premium</a>
      </nav>
    </header>
    <main>
      <div data-testid="primaryColumn">
        <div role="tablist">
          <div role="tab" aria-selected="true" id="tab-for-you">For you</div>
          <div role="tab" aria-selected="false" id="tab-following">Following</div>
        </div>
        <div data-testid="cellInnerDiv" id="cell-99001">
          <article data-testid="tweet">
            <div data-testid="User-Name">
              <a href="/v09_cockpit_a"><span>Cockpit Author A</span></a>
              <a href="/v09_cockpit_a/status/99001"><time>20m</time></a>
            </div>
            <div data-testid="tweetText">Testing Quick Peek 2.5 Community Note, Poll &amp; J/K stepping!</div>
          </article>
        </div>
        <div data-testid="cellInnerDiv" id="cell-99002">
          <article data-testid="tweet">
            <div data-testid="User-Name">
              <a href="/v09_cockpit_b"><span>Cockpit Author B</span></a>
              <a href="/v09_cockpit_b/status/99002"><time>18m</time></a>
            </div>
            <div data-testid="tweetText">Second clean timeline post reached via J shortcut!</div>
          </article>
        </div>
      </div>
    </main>
    <script>
      window.__kxcTabClicks = 0;
      const fy = document.getElementById('tab-for-you');
      const fl = document.getElementById('tab-following');
      fl.addEventListener('click', () => {
        window.__kxcTabClicks += 1;
        fy.setAttribute('aria-selected', 'false');
        fl.setAttribute('aria-selected', 'true');
      });
    </script>
  </body>
</html>`;
}

export async function verifyXhrSubclassCoexistence(page: Page): Promise<void> {
  const result = await page.evaluate(async () => {
    // Simulate uBlock Origin Lite style XMLHttpRequest.prototype getter hook over our subclass
    const OrigXHR = window.XMLHttpRequest;
    const xhr = new OrigXHR();
    return await new Promise<{ ok: boolean; len: number; err?: string }>(
      (resolve) => {
        xhr.onload = () => {
          try {
            const text = xhr.responseText;
            const parsed = JSON.parse(text);
            resolve({
              ok: Boolean(parsed?.data?.home),
              len: text.length,
            });
          } catch (err) {
            resolve({ ok: false, len: 0, err: String(err) });
          }
        };
        xhr.onerror = () => resolve({ ok: false, len: 0, err: 'xhr-error' });
        xhr.open('GET', 'https://x.com/i/api/graphql/mockV09/HomeTimeline');
        xhr.send();
      }
    );
  });
  assert(
    result.ok && result.len > 20,
    `XHR GraphQL subclass coexistence check failed: ${JSON.stringify(result)}`
  );
}
