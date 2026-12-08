import { expect, test } from '@playwright/test';

test('busca razas por alias y conserva la ficha al editar y retirar', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/public/business', (route) =>
    route.fulfill({ json: { services: [], contact: null } }),
  );
  await page.route('**/api/management/services/page?*', (route) =>
    route.fulfill({ json: { items: [], hasNext: false, totalItems: 0, totalPages: 0 } }),
  );
  const breed = {
    id: 'breed-cat',
    name: 'Azul ruso',
    aliases: 'Azul de casa',
    documentedAliases: ['Russian Blue'],
    active: true,
    sourceUrl: 'https://fifeweb.org/cats/breeds/',
    sourceCode: 'RUS',
    sourceStatus: 'definitive',
  };
  await page.route('**/api/management/breeds/Perro?*', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/management/breeds/Gato?*', (route) => {
    const term = new URL(route.request().url()).searchParams.get('q');
    return route.fulfill({ json: !term || term === 'Russian Blue' ? [breed] : [] });
  });
  await page.route('**/api/management/breeds/Gato/breed-cat', (route) => {
    expect(route.request().method()).toBe('PUT');
    const input = route.request().postDataJSON();
    expect(input).toEqual({ name: 'Gato azul ruso', aliases: 'Azul de casa' });
    breed.name = input.name;
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/management/breeds/Gato/breed-cat/active?*', (route) => {
    expect(route.request().method()).toBe('PUT');
    expect(new URL(route.request().url()).searchParams.get('active')).toBe('false');
    breed.active = false;
    return route.fulfill({ status: 204 });
  });

  await page.goto('/gestion/servicios');
  await page.getByRole('button', { name: 'Gestionar razas' }).click();
  await page.getByRole('combobox', { name: 'Especie' }).click();
  await page.getByRole('option', { name: 'Gato', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Buscar razas' }).fill('Russian Blue');
  await expect(page.getByRole('link', { name: /Fuente oficial.*RUS/ })).toBeVisible();
  await page.getByRole('button', { name: 'Editar Azul ruso' }).click();
  await expect(page.getByText('Nombres documentados: Russian Blue')).toBeVisible();
  await page.getByLabel('Nombre de la raza').fill('Gato azul ruso');
  await page.getByRole('button', { name: 'Guardar raza' }).click();
  await expect(page.getByRole('searchbox', { name: 'Buscar razas' })).toHaveValue('Russian Blue');
  await page.getByRole('button', { name: 'Retirar Gato azul ruso' }).click();
  await expect(page.getByRole('button', { name: 'Recuperar Gato azul ruso' })).toBeVisible();
});
