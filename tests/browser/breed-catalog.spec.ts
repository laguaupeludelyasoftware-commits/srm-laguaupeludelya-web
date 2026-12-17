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
  const results = page.waitForResponse(
    (response) => new URL(response.url()).searchParams.get('q') === 'Russian Blue',
  );
  await page.getByRole('searchbox', { name: 'Buscar razas' }).fill('Russian Blue');
  await results;
  await expect(page.getByText('Russian Blue', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Fuente oficial/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Editar Azul ruso' }).click();
  await expect(page.getByText('Nombres documentados: Russian Blue')).toBeVisible();
  await page.getByLabel('Nombre de la raza').fill('Gato azul ruso');
  await page.getByRole('button', { name: 'Guardar raza' }).click();
  await expect(page.getByRole('searchbox', { name: 'Buscar razas' })).toHaveValue('Russian Blue');
  await page.getByRole('button', { name: 'Retirar Gato azul ruso' }).click();
  await expect(page.getByRole('button', { name: 'Recuperar Gato azul ruso' })).toBeVisible();
});

test('gestiona y retira variedades desde su raza', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/public/business', (route) =>
    route.fulfill({ json: { services: [], contact: null } }),
  );
  await page.route('**/api/management/services/page?*', (route) =>
    route.fulfill({ json: { items: [], hasNext: false, totalItems: 0, totalPages: 0 } }),
  );
  await page.route('**/api/management/breeds/Perro?*', (route) =>
    route.fulfill({
      json: [{ id: 'caniche', name: 'Caniche', aliases: '', active: true }],
    }),
  );
  const active = { toy: true };
  await page.route('**/api/management/breeds/Perro/caniche/varieties', (route) =>
    route.fulfill({
      json: [
        {
          id: 'toy',
          name: 'Toy',
          aliases: 'Caniche Toy',
          active: active.toy,
          pets: 2,
          sourceUrl: 'https://www.fci.be/es/nomenclature/CANICHE-172.html',
        },
      ],
    }),
  );
  await page.route('**/api/management/breeds/Perro/caniche/varieties/toy/active?*', (route) => {
    expect(route.request().method()).toBe('PUT');
    expect(new URL(route.request().url()).searchParams.get('active')).toBe('false');
    active.toy = false;
    return route.fulfill({ status: 204 });
  });
  await page.goto('/gestion/servicios');
  await page.getByRole('button', { name: 'Gestionar razas' }).click();
  await page.getByRole('searchbox', { name: 'Buscar razas' }).fill('Caniche Toy');
  await page.getByRole('button', { name: 'Variedades de Caniche' }).click();
  await expect(page.getByRole('heading', { name: 'Variedades de Caniche' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Fuente oficial' })).toHaveCount(0);
  await expect(page.getByText('Fichas vinculadas: 2')).toBeVisible();
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'Retirar Toy' }).click();
  expect(active.toy).toBe(true);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Retirar Toy' }).click();
  await expect(page.getByRole('button', { name: 'Recuperar Toy' })).toBeVisible();
  await page.getByRole('button', { name: 'Volver a razas' }).click();
  await expect(page.getByRole('searchbox', { name: 'Buscar razas' })).toHaveValue('Caniche Toy');
});
