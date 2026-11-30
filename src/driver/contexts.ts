// Independent browser contexts inside one Chrome: separate cookies, storage and
// cache, like two different people at two different machines, without paying for
// a second Chrome. Used by variant probes (one fresh context per variant) and by
// the two-actor sequence check (one context per actor).
import { Page, type Browser, type WaitUntil } from './page.js';

export class BrowserContext {
  private readonly pages = new Set<Page>();
  private disposed = false;

  constructor(private readonly browser: Browser, readonly id: string, private readonly waitUntil: WaitUntil) {}

  /** Opens a blank page in this context. */
  async newPage(): Promise<Page> {
    const cdp = this.browser.cdp;
    const { targetId } = await cdp.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank', browserContextId: this.id });
    const { sessionId } = await cdp.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(cdp, targetId, sessionId);
    page.waitUntil = this.waitUntil;
    await page.init();
    this.pages.add(page);
    return page;
  }

  /** Closes the context and every page in it. Safe to call twice. */
  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    for (const p of this.pages) await p.close().catch(() => undefined);
    await this.browser.cdp.send('Target.disposeBrowserContext', { browserContextId: this.id }).catch(() => undefined);
  }
}

/** A new incognito-style context in `browser`. */
export async function newBrowserContext(browser: Browser, waitUntil: WaitUntil = 'load'): Promise<BrowserContext> {
  const { browserContextId } = await browser.cdp.send<{ browserContextId: string }>('Target.createBrowserContext', { disposeOnDetach: false });
  return new BrowserContext(browser, browserContextId, waitUntil);
}
