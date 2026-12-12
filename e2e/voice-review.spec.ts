import { expect, test, type Page } from '@playwright/test';
import { openWithShops } from './shops';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

declare global {
  interface Window {
    testSpeech: {
      lang: string;
      stopped: boolean;
      aborted: boolean;
      result: (parts: string[], interim?: boolean) => void;
      onerror?: (event: { error: string }) => void;
      onend?: () => void;
    };
  }
}

async function openReview(page: Page, api: 'standard' | 'webkit' | 'unsupported' | 'pending' = 'standard') {
  await page.addInitScript((api) => {
    class Recognition {
      lang = '';
      stopped = false;
      aborted = false;
      onstart?: () => void;
      onresult?: (event: { resultIndex: number; results: unknown[] }) => void;
      start() {
        window.testSpeech = this;
        if (api !== 'pending') this.onstart?.();
      }
      stop() {
        this.stopped = true;
      }
      abort() {
        this.aborted = true;
      }
      // Each event contains the entire session. Only the last part may still change.
      result(parts: string[], interim = false) {
        const results = parts.map((transcript, i) =>
          Object.assign([{ transcript }], { isFinal: !interim || i < parts.length - 1 }),
        );
        this.onresult?.({ resultIndex: parts.length - 1, results });
      }
    }
    Object.assign(window, {
      SpeechRecognition: api === 'standard' || api === 'pending' ? Recognition : undefined,
      webkitSpeechRecognition: api === 'webkit' ? Recognition : undefined,
    });
  }, api);
  await page.route('https://webapi.amap.com/maps?**', (route) => route.abort());
  await openWithShops(page);
  await button(page, '常青书店').click();
  await button(page, '写点评').click();
}

test('voice results become editable fields once the last segment arrives after stop', async ({ page }) => {
  await openReview(page);
  const content = page.locator('#review-content');
  const score = page.getByRole('slider');
  await button(page, '开始录音').click();
  expect(await page.evaluate(() => window.testSpeech.lang)).toBe('zh-CN');
  await expect(button(page, '提交点评')).toBeDisabled();
  const first = '我给这家店打四点五分，人均八十，';
  await page.evaluate((first) => {
    window.testSpeech.result(['我给这家店打三分'], true);
    window.testSpeech.result([first]);
    window.testSpeech.result([first, '牛肉面'], true);
  }, first);
  await expect(page.getByRole('dialog')).toContainText('牛肉面');
  await button(page, '停止录音').click();
  expect(await page.evaluate(() => window.testSpeech.stopped)).toBe(true);
  await expect(button(page, '提交点评')).toBeDisabled();
  await page.evaluate((first) => {
    window.testSpeech.result([first, '牛肉面很香。']);
    window.testSpeech.onend?.();
  }, first);
  await expect(score).toHaveValue('4.5');
  await expect(page.locator('#review-price')).toHaveValue('80');
  await expect(content).toHaveValue('牛肉面很香。');
  await content.fill('牛肉面很香，汤也好喝。');
  await expect(button(page, '撤销')).toHaveCount(0);
  await button(page, '提交点评').click();
  await expect(page.getByRole('article').getByText('牛肉面很香，汤也好喝。')).toBeVisible();
  await button(page, '编辑点评').click();
  await button(page, '开始录音').click();
  await page.evaluate(() => {
    window.testSpeech.result(['下次还来。']);
    window.testSpeech.onend?.();
  });
  await expect(content).toHaveValue(/^牛肉面很香，汤也好喝。\s*下次还来。$/);
  await expect(score).toHaveValue('4.5');
  await expect(page.locator('#review-price')).toHaveValue('80');
  await button(page, '撤销').click();
  await expect(content).toHaveValue('牛肉面很香，汤也好喝。');
});

test('cancel and dialog close abort recognition and discard late results', async ({ page }) => {
  await openReview(page, 'webkit');
  await page.locator('#review-content').fill('保留这句');
  await button(page, '开始录音').click();
  await page.evaluate(() => window.testSpeech.result(['我打零分，等得太久。']));
  await button(page, '取消录音').click();
  expect(await page.evaluate(() => window.testSpeech.aborted)).toBe(true);
  await page.evaluate(() => {
    window.testSpeech.result(['迟到的结果']);
    window.testSpeech.onend?.();
  });
  await expect(page.locator('#review-content')).toHaveValue('保留这句');
  await expect(page.getByRole('slider')).toHaveValue('5');
  await button(page, '开始录音').click();
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click();
  await expect.poll(() => page.evaluate(() => window.testSpeech.aborted)).toBe(true);
});

test('on network interruption only confirmed speech is filled and can be undone', async ({ page }) => {
  await openReview(page);
  await page.locator('#review-content').fill('已有内容');
  await button(page, '开始录音').click();
  await page.evaluate(() => {
    window.testSpeech.result(['我打四分，面条很香。', '还没说完'], true);
    window.testSpeech.onerror?.({ error: 'network' });
    window.testSpeech.onend?.();
  });
  await expect(page.getByRole('dialog')).toContainText('识别中断');
  await expect(page.locator('#review-content')).toHaveValue('已有内容\n面条很香。');
  await expect(page.getByRole('slider')).toHaveValue('4');
  await button(page, '撤销').click();
  await expect(page.locator('#review-content')).toHaveValue('已有内容');
  await expect(page.getByRole('slider')).toHaveValue('5');
});

test('an empty recording is retryable and a score alone needs review text', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openReview(page);
  await button(page, '开始录音').click();
  await page.evaluate(() => window.testSpeech.onend?.());
  await expect(page.getByRole('dialog')).toContainText('没听清');
  await button(page, '开始录音').click();
  await page.evaluate(() => {
    window.testSpeech.result(['我打零分。']);
    window.testSpeech.onend?.();
  });
  await expect(page.getByRole('slider')).toHaveValue('0');
  await expect(page.locator('#review-content')).toHaveValue('');
  await button(page, '提交点评').click();
  await expect(page.getByRole('dialog')).toContainText('点评内容不能为空');
  await button(page, '撤销').click();
  await expect(page.getByRole('slider')).toHaveValue('5');
});

test('a blocked microphone unlocks the form even without a browser speech event', async ({ page }) => {
  await page.context().grantPermissions([]);
  await openReview(page, 'pending');
  await button(page, '开始录音').click();
  await expect(page.getByRole('dialog')).toContainText('请在浏览器设置中允许本站使用麦克风');
  await expect(page.locator('#review-content')).toBeEditable();
  expect(await page.evaluate(() => window.testSpeech.aborted)).toBe(true);
});

for (const scenario of ['denied', 'unsupported']) {
  test(`typing remains available when recognition is ${scenario}`, async ({ page }) => {
    await openReview(page, scenario === 'denied' ? 'standard' : 'unsupported');
    if (scenario === 'denied') {
      await button(page, '开始录音').click();
      await page.evaluate(() => {
        window.testSpeech.onerror?.({ error: 'not-allowed' });
        window.testSpeech.onend?.();
      });
      await expect(page.getByRole('dialog')).toContainText('麦克风');
    } else {
      await expect(page.getByRole('dialog')).toContainText('不支持');
      await page.locator('#review-content').fill('四星半，人均八十，汤很鲜');
      await button(page, '从点评内容提取评分和人均').click();
      await expect(page.getByRole('slider')).toHaveValue('4.5');
      await expect(page.locator('#review-price')).toHaveValue('80');
      await expect(page.locator('#review-content')).toHaveValue('汤很鲜');
    }
    await page.locator('#review-content').fill('手写点评');
    await button(page, '提交点评').click();
    await expect(page.getByRole('article').getByText('手写点评', { exact: true })).toBeVisible();
  });
}
