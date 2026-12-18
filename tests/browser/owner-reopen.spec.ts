import { chromium, expect, test } from '@playwright/test';

for (const remember of [false, true]) {
  test(`reabre el navegador con persistencia ${remember ? 'activada' : 'desactivada'}`, async ({
    baseURL,
  }, info) => {
    test.skip(info.project.name !== 'escritorio', 'Reinicio de navegador de escritorio');
    const profile = info.outputPath('profile');
    async function open() {
      const context = await chromium.launchPersistentContext(profile, {
        baseURL,
        channel: process.platform === 'win32' ? 'msedge' : undefined,
      });
      await context.route('**/api/**', (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        if (path === '/api/auth/login') return route.fulfill({ json: { token: 'temporary' } });
        if (path !== '/api/management/session') return route.fulfill({ json: [] });
        if (request.method() === 'POST')
          return route.fulfill({
            headers: {
              'Set-Cookie':
                'owner_device=test; HttpOnly; SameSite=Strict; Path=/api/management; Max-Age=2592000',
            },
            json: { token: 'device-test' },
          });
        return route.fulfill({ status: 204 });
      });
      return context;
    }
    let context = await open();
    try {
      const page = await context.newPage();
      await page.goto('/acceso-gestion');
      await page.getByLabel('Usuario').fill('nazaret');
      await page.getByLabel('Contraseña').fill('test-password');
      const option = page.getByLabel(/Recordar en este dispositivo/);
      await expect(option).not.toBeChecked();
      if (remember) await option.check();
      await page.getByRole('button', { name: 'Entrar' }).click();
      await expect(page.getByRole('navigation', { name: 'Gestión' })).toBeVisible();
      await context.close();
      context = await open();
      const reopened = await context.newPage();
      const cookies = await context.cookies(new URL('/api/management/session', baseURL).href);
      expect(
        cookies.some(
          (cookie) =>
            cookie.name === 'owner_device' &&
            cookie.httpOnly &&
            cookie.value === 'test' &&
            cookie.expires > Date.now() / 1000,
        ),
      ).toBe(remember);
      const check = remember ? reopened.waitForResponse('**/api/management/session') : null;
      await reopened.goto('/gestion');
      if (check) {
        const headers = await (await check).request().allHeaders();
        expect(headers.authorization).toBe('Bearer device-test');
        expect(headers.cookie).toContain('owner_device=test');
        await reopened.getByRole('button', { name: 'Cerrar sesión' }).click();
      }
      await expect(reopened).toHaveURL(/\/acceso-gestion$/);
      await reopened.goto('/gestion');
      await expect(reopened).toHaveURL(/\/acceso-gestion$/);
    } finally {
      await context.close();
    }
  });
}
