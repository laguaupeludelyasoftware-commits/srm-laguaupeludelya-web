import { test, expect } from '@playwright/test';

test('catálogo vacío, búsqueda sin resultados y configuración del primer servicio', async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/public/business', (route) =>
    route.fulfill({ json: { services: [], contact: null } }),
  );
  await page.route('**/api/management/services/page?*', (route) =>
    route.fulfill({ json: { items: [], totalItems: 0, totalPages: 0, hasNext: false } }),
  );
  await page.route('**/api/management/services', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/management/extras', (route) => route.fulfill({ json: [] }));
  const options = { minWeight: 0.1, maxWeight: 150, step: 0.1, coats: ['Corto', 'Largo'] };
  await page.route('**/api/public/pet-options/*', (route) => route.fulfill({ json: options }));
  await page.route('**/api/management/pet-options/Gato', (route) => {
    expect(route.request().method()).toBe('PUT');
    expect(route.request().postDataJSON()).toEqual({
      minWeight: 1,
      maxWeight: 10,
      step: 0.5,
      coats: ['Corto', 'Largo', 'Semilargo'],
    });
    return route.fulfill({ json: route.request().postDataJSON() });
  });
  await page.route('**/api/management/notifications', (route) =>
    route.fulfill({
      json: {
        pending: [
          {
            id: 'p',
            label: 'Validar cliente',
            detail: 'Ana',
            client: 'c',
            date: '2026-12-01T10:00:00',
          },
        ],
        activity: [],
      },
    }),
  );
  await page.goto('/gestion/servicios');
  const empty = page.locator('.empty-state');
  await expect(empty).toContainText('Todavía no hay servicios');
  await expect(empty.locator('svg').first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: /Paginación de servicios/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const bell = page.getByRole('button', { name: 'Notificaciones, 1 pendientes' });
  await bell.click();
  await expect(page.getByRole('link', { name: /Validar cliente/ })).toHaveAttribute(
    'href',
    '/gestion/clientes?cliente=c',
  );
  await page.keyboard.press('Escape');
  await expect(bell).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Buscar servicios' });
  await search.fill('baño');
  await expect(empty).toContainText('No hay coincidencias');
  await expect(page.getByText('Crear el primer servicio')).toHaveCount(0);
  await search.clear();
  await expect(empty).toContainText('Todavía no hay servicios');
  await page.getByRole('button', { name: 'Mantos y pesos' }).click();
  await page.getByLabel('Especie del catálogo').selectOption('Gato');
  await page.getByLabel('Peso mínimo').fill('1');
  await page.getByLabel('Peso máximo').fill('10');
  await page.getByLabel('Incremento').fill('0.5');
  await page.getByLabel('Mantos disponibles').fill('Corto\nLargo\nSemilargo');
  await page.getByRole('button', { name: 'Guardar mantos y pesos' }).click();
  await expect(page.getByText('Opciones guardadas para Gato.')).toBeVisible();
  await page.getByRole('button', { name: 'Volver a servicios' }).click();
  await empty.getByRole('button', { name: 'Crear el primer servicio' }).click();
  await page.getByRole('button', { name: 'Crear iguala' }).click();
  await expect(page.getByRole('heading', { name: 'Nueva iguala' })).toBeVisible();
  await expect(page.getByLabel(/Plazo de la iguala/)).toHaveValue('35');
  await expect(page.getByLabel(/autorizaciones por perro/)).toHaveCount(0);
});
