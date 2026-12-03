import { expect, test } from '@playwright/test';

test('mantiene visible la navegación mientras vuelve a comprobar la sesión', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  let release: () => void = () => {};
  const recheck = new Promise<void>((resolve) => {
    release = resolve;
  });
  let holdCheck = false;
  await page.route('**/api/management/session', async (route) => {
    if (!holdCheck) return route.fulfill({ status: 204 });
    await recheck;
    await route.fulfill({ status: 403 });
  });
  await page.route('**/api/management/services', (route) => route.fulfill({ json: [] }));
  try {
    await page.goto('/gestion');
    const navigation = page.getByRole('navigation', { name: 'Gestión' });
    await navigation.evaluate((element) => element.setAttribute('data-mounted', 'original'));
    if ((page.viewportSize()?.width ?? 1440) <= 640) {
      const fits = await navigation.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      );
      expect(fits).toBe(true);
      await expect(navigation.getByRole('link')).toHaveCount(7);
    }
    holdCheck = true;
    const check = page.waitForRequest('**/api/management/session', { timeout: 10000 });
    await navigation.getByRole('link', { name: 'Servicios y tarifas' }).click();
    await check;
    await expect(navigation).toBeVisible();
    await expect(navigation).toHaveAttribute('data-mounted', 'original');
    await expect(page.getByText('Comprobando sesión…')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page).toHaveURL(/\/acceso-gestion$/);
});

test('protege la configuración y actualiza el contacto de la landing', async ({ page }) => {
  let contact = { phone: '746044453', address: 'C/ Dionisio Acedo n.º 6' };
  await page.route('**/api/public/business', (route) =>
    route.fulfill({ json: { contact, services: [] } }),
  );
  await page.route('**/api/auth/login', (route) =>
    route.fulfill({ json: { token: 'owner-test' } }),
  );
  await page.route('**/api/management/session', (route) =>
    route.fulfill({
      status: route.request().headers().authorization === 'Bearer owner-test' ? 204 : 403,
    }),
  );
  await page.route('**/api/management/contact', (route) => {
    expect(route.request().headers().authorization).toBe('Bearer owner-test');
    contact = route.request().postDataJSON();
    return route.fulfill({ json: contact });
  });

  await page.goto('/');
  await expect(page.locator('a[href="/gestion"]')).toHaveCount(0);
  await page.goto('/gestion/configuracion');
  await expect(page).toHaveURL(/\/acceso-gestion$/);
  await page.getByLabel('Usuario').fill('nazaret');
  await page.getByLabel('Contraseña').fill('test-password');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/gestion\/configuracion$/);
  await expect(page.getByRole('heading', { name: 'Contacto de la web' })).toHaveCount(0);
  const contactLink = page
    .getByRole('navigation', { name: 'Gestión' })
    .getByRole('link', { name: 'Contacto y WhatsApp' });
  await contactLink.click();
  await expect(contactLink).toHaveAttribute('aria-current', 'page');
  await expect(
    page.getByRole('heading', { name: 'Recordatorios automáticos por WhatsApp' }),
  ).toBeVisible();
  await page.getByLabel('Teléfono').fill('600555444');
  await page.getByLabel('Número de WhatsApp').fill('600555445');
  await page.getByLabel('Ubicación en el mapa').fill('Entrada por la plaza');
  await page.getByRole('button', { name: 'Publicar contacto' }).click();
  await expect(page.getByText('Contacto publicado en la web.')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/acceso-gestion$/);
  await page.goto('/gestion');
  await expect(page).toHaveURL(/\/acceso-gestion$/);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Llamar al local' })).toHaveAttribute(
    'href',
    'tel:+34600555444',
  );
  await expect(page.getByRole('link', { name: 'Preguntar por WhatsApp' })).toHaveAttribute(
    'href',
    'https://wa.me/34600555445',
  );
  await expect(page.getByRole('link', { name: 'Abrir indicaciones' })).toHaveAttribute(
    'href',
    /destination=Entrada\+por\+la\+plaza/,
  );
});

test('previsualiza un borrador de portada y lo publica cuando Nazaret lo decide', async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  let draft: Record<string, string> = {};
  let published: Record<string, string> = {};
  await page.route('**/api/public/business', (route) =>
    route.fulfill({ json: { contact: null, services: [], hours: [], landingCopy: published } }),
  );
  await page.route('**/api/management/landing-copy', (route) => {
    if (route.request().method() === 'PUT') draft = route.request().postDataJSON();
    return route.fulfill({ json: { draft, published } });
  });
  await page.route('**/api/management/landing-copy/publish', (route) => {
    expect(route.request().postDataJSON()).toEqual(draft);
    published = draft;
    return route.fulfill({ json: { draft, published } });
  });
  await page.goto('/gestion/configuracion');
  await page
    .getByRole('navigation', { name: 'Gestión' })
    .getByRole('link', { name: 'Portada' })
    .click();
  await expect(page).toHaveURL(/\/gestion\/portada$/);
  await page.getByLabel('Titular principal').fill('Cuidado a su ritmo');
  await page.getByLabel('Nombre público del negocio').fill('La Pelu de Lya');
  await page.getByLabel('Primera frase de la franja').fill('Cada visita a su ritmo');
  await page.getByLabel('Título de la página', { exact: true }).fill('Peluquería de Lya');
  await page.getByLabel('Descripción de la página').fill('Cuidado en cada visita.');
  await page.getByLabel('Descripción alternativa del logotipo').fill('Nuevo logotipo de Lya');
  await page.getByLabel('Sustituir logotipo').setInputFiles('public/logo.jpeg');
  await page.getByLabel('Descripción alternativa de la foto').fill('Nueva foto de la peluquería');
  await page
    .getByLabel('Sustituir foto de filosofía')
    .setInputFiles('public/imagen-landing-page.webp');
  const hero = page.getByRole('region', { name: 'Presentación', exact: true });
  await hero.getByRole('button', { name: 'Ver vista previa' }).click();
  const preview = hero.getByRole('region', { name: 'Vista previa de Presentación' });
  await expect(preview.getByText('Cuidado a su ritmo', { exact: false })).toBeVisible();
  await expect(preview.locator('img[alt="Nuevo logotipo de Lya"]')).toHaveAttribute(
    'src',
    /^blob:/,
  );
  await expect(preview.locator('#filosofia')).toHaveCount(0);
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(page.getByText('Borrador guardado.')).toBeVisible();
  await expect(preview.locator('img[alt="Nuevo logotipo de Lya"]')).toHaveAttribute(
    'src',
    /^data:image\/webp;base64,UklGR/,
  );
  const philosophy = page.getByRole('region', { name: 'Filosofía', exact: true });
  await philosophy.getByRole('button', { name: 'Ver vista previa' }).click();
  await expect(philosophy.locator('img[alt="Nueva foto de la peluquería"]')).toHaveAttribute(
    'src',
    /^data:image\/webp;base64,UklGR/,
  );
  await expect(preview).toHaveCount(0);
  expect(published).toEqual({});
  await page.getByRole('button', { name: 'Publicar portada' }).click();
  await expect(page.getByText('Textos publicados en la portada.')).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Cuidado a su ritmo');
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'La Pelu de Lya, inicio' }),
  ).toBeVisible();
  await expect(page.getByText('Cada visita a su ritmo')).toBeVisible();
  await expect(page).toHaveTitle('Peluquería de Lya');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    'Cuidado en cada visita.',
  );
});

test('comprueba la confirmación y limpia las contraseñas después de cambiarlas', async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  let submitted = 0;
  await page.route('**/api/management/password', (route) => {
    submitted++;
    expect(route.request().headers().authorization).toBe('Bearer owner-test');
    expect(route.request().postDataJSON()).toEqual({
      currentPassword: 'previous-password',
      newPassword: 'replacement-password',
      confirmation: 'replacement-password',
    });
    return route.fulfill({ status: 204 });
  });
  await page.goto('/gestion/configuracion');
  await page
    .getByRole('navigation', { name: 'Gestión' })
    .getByRole('link', { name: 'Contraseña' })
    .click();
  await expect(page).toHaveURL(/\/gestion\/contrasena$/);
  await page.getByLabel('Contraseña actual').fill('previous-password');
  await page.getByLabel('Nueva contraseña', { exact: true }).fill('replacement-password');
  await page.getByLabel('Repite la nueva contraseña').fill('different-password');
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page.getByText('Las contraseñas nuevas no coinciden.')).toBeVisible();
  expect(submitted).toBe(0);

  await page.getByLabel('Repite la nueva contraseña').fill('replacement-password');
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page.getByText('Contraseña actualizada.')).toBeVisible();
  await expect(page.getByLabel('Contraseña actual')).toBeEmpty();
});

test('pagina, busca y elimina una ficha desde el directorio de clientes', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  const ana = { id: 'ana', name: 'Ana', email: null, hasAccount: false };
  const bea = {
    id: 'bea',
    name: 'Bea',
    alias: 'Bea de Luna',
    email: null,
    hasAccount: false,
    phone: '600555222',
  };
  let archived = false;
  await page.route('**/api/management/clients/page?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const q = params.get('q');
    const items = q ? (archived ? [] : [bea]) : params.get('page') === '1' ? [bea] : [ana];
    const total = q ? items.length : archived ? 1 : 2;
    return route.fulfill({
      json: {
        items,
        hasNext: !q && params.get('page') === '0' && !archived,
        totalItems: total,
        totalPages: total,
      },
    });
  });
  await page.route('**/api/management/clients/bea/summary', (route) =>
    route.fulfill({ json: bea }),
  );
  await page.route('**/api/management/clients/bea/pets', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/management/clients/bea', (route) => {
    if (route.request().method() === 'DELETE') {
      archived = true;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: { name: bea.name, alias: bea.alias, phone: bea.phone, notes: '' } });
  });
  await page.goto('/gestion/clientes');
  await expect(page.getByRole('link', { name: 'Ver ficha de Ana' })).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) <= 580) {
    const navigation = page.getByRole('navigation', { name: 'Gestión', exact: true });
    const layout = await navigation.evaluate((nav) => ({
      rows: new Set(Array.from(nav.querySelectorAll('a'), (link) => link.offsetTop)).size,
      scrollable: nav.scrollWidth > nav.clientWidth,
    }));
    expect(layout).toEqual({ rows: 1, scrollable: true });
  }
  const topPagination = page.getByRole('navigation', { name: 'Paginación de clientes superior' });
  const bottomPagination = page.getByRole('navigation', {
    name: 'Paginación de clientes inferior',
  });
  for (const pagination of [topPagination, bottomPagination]) {
    const previous = pagination.getByRole('button', { name: 'Anterior' });
    const next = pagination.getByRole('button', { name: 'Siguiente' });
    await expect(previous).toBeVisible();
    await expect(next).toBeVisible();
    expect((await previous.boundingBox())?.y).toBe((await next.boundingBox())?.y);
  }
  await topPagination.getByRole('button', { name: 'Siguiente' }).click();
  await expect(topPagination.getByText('Página 2 de 2 · 2 clientes')).toBeVisible();
  await expect(bottomPagination.getByText('Página 2 de 2 · 2 clientes')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver ficha de Bea de Luna (Bea)' })).toBeVisible();
  await page.getByLabel('Buscar por nombre, alias, teléfono o correo').fill('de Luna');
  await expect(topPagination.getByText('Página 1 de 1 · 1 cliente')).toBeVisible();
  await expect(bottomPagination.getByRole('button', { name: 'Anterior' })).toBeDisabled();
  await expect(bottomPagination.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
  await page.getByRole('link', { name: 'Ver ficha de Bea de Luna (Bea)' }).click();
  await expect(page.getByRole('heading', { name: 'Bea de Luna (Bea)', exact: true })).toBeVisible();
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Bea');
  await expect(page.getByLabel('Alias interno')).toHaveValue('Bea de Luna');
  await page.getByRole('button', { name: 'Eliminar cliente' }).click();
  await expect(page.getByText(/Se borrarán definitivamente/)).toBeVisible();
  expect(archived).toBe(false);
  await page.getByRole('button', { name: 'Confirmar eliminación' }).click();
  await expect(page).toHaveURL(/\/gestion\/clientes$/);
  await expect(page.getByText('No hay coincidencias')).toBeVisible();
  expect(archived).toBe(true);
});
