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
  let reminders = { enabled: false, leadHours: 24 };
  await page.route('**/api/management/whatsapp-reminders', (route) => {
    if (route.request().method() === 'PUT') reminders = route.request().postDataJSON();
    return route.fulfill({
      json: {
        ...reminders,
        providerEnabled: true,
        attempts: [
          {
            appointmentId: 'test',
            startsAt: '2026-12-01T10:00:00',
            status: 'ACCEPTED',
            httpStatus: 200,
          },
        ],
      },
    });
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
  await expect(page.getByText(contact.address)).toBeVisible();
  await expect(page.getByText('Desactivados', { exact: true })).toBeVisible();
  await expect(page.getByText('Aceptado por WhatsApp')).toBeVisible();
  await page.getByRole('button', { name: 'Editar recordatorios' }).click();
  await page.getByLabel('Horas de antelación').fill('12');
  await page.getByLabel('Activar recordatorios automáticos').check();
  await page.getByRole('button', { name: 'Guardar recordatorios' }).click();
  await expect(page.getByText('Activos', { exact: true })).toBeVisible();
  await expect(page.getByText('Antelación configurada: 12 h antes de la cita.')).toBeVisible();
  await page.getByRole('button', { name: 'Editar contacto' }).click();
  await page.getByLabel('Teléfono').fill('600555444');
  await page.getByLabel('Número de WhatsApp').fill('600555445');
  await page.getByLabel('Usuario de Instagram').fill('pelu.lya');
  await page.route('https://nominatim.openstreetmap.org/**', (route) =>
    route.fulfill({ json: [{ display_name: 'Entrada del local', lat: '39.471', lon: '-6.37' }] }),
  );
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
  await page.getByLabel('Ubicación en el mapa').fill('Entrada por la plaza');
  await page.getByRole('button', { name: 'Buscar en el mapa' }).click();
  await page.getByRole('button', { name: 'Entrada del local', exact: true }).first().click();
  await expect(page.getByLabel('Ubicación en el mapa')).toHaveValue('39.471000, -6.370000');
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click();
  await page.getByRole('button', { name: 'Editar contacto' }).click();
  await expect(page.getByLabel('Ubicación en el mapa')).toHaveValue(contact.address);
  await page.getByLabel('Teléfono').fill('600555444');
  await page.getByLabel('Número de WhatsApp').fill('600555445');
  await page.getByLabel('Usuario de Instagram').fill('pelu.lya');
  await page.route('https://nominatim.openstreetmap.org/**', (route) => route.abort());
  const location = page.getByLabel('Ubicación en el mapa');
  await location.fill('Entrada por la plaza');
  await page.getByRole('button', { name: 'Buscar en el mapa' }).click();
  await expect(page.getByText(/No se pudo buscar la dirección/)).toBeVisible();
  await location.fill('39.471, -6.37');
  await location.press('Enter');
  await expect(location).toHaveValue('39.471000, -6.370000');
  await page.locator('.leaflet-container').click({ position: { x: 85, y: 170 } });
  await expect(location).not.toHaveValue('39.471000, -6.370000');
  const destination = await location.inputValue();
  await expect(page.locator('.business-pin')).toBeVisible();
  await page.getByRole('button', { name: 'Publicar contacto' }).click();
  await expect(page.getByText('Contacto publicado en la web.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Destino del mapa: ' + destination)).toBeVisible();
  await expect(page.getByText(contact.address)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/acceso-gestion$/);
  await page.goto('/gestion');
  await expect(page).toHaveURL(/\/acceso-gestion$/);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Llamar al local' })).toHaveAttribute(
    'href',
    'tel:+34600555444',
  );
  await expect(page.getByRole('link', { name: 'Ver Instagram' })).toHaveAttribute(
    'href',
    'https://www.instagram.com/pelu.lya/',
  );
  await expect(page.getByRole('link', { name: 'Preguntar por WhatsApp' })).toHaveAttribute(
    'href',
    'https://wa.me/34600555445',
  );
  const directions = page.getByRole('link', { name: 'Abrir indicaciones' });
  await expect(directions).toBeVisible();
  const map = page.locator('iframe[src*="google.com/maps"]');
  expect(new URL((await directions.getAttribute('href'))!).searchParams.get('destination')).toBe(
    destination,
  );
  expect(new URL((await map.getAttribute('src'))!).searchParams.get('q')).toBe(destination);
});

test('previsualiza un borrador de portada y lo publica cuando Nazaret lo decide', async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  let draft: Record<string, string> = {};
  let published: Record<string, string> = {};
  const service = { id: 'bano', name: 'Baño', description: 'Baño y secado', species: ['Perro'] };
  await page.route('**/api/public/business', (route) =>
    route.fulfill({
      json: { contact: null, services: [service], hours: [], landingCopy: published },
    }),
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
    .getByRole('link', { name: 'Contenido web' })
    .click();
  await expect(page).toHaveURL(/\/gestion\/portada$/);
  const preview = page.getByRole('region', { name: 'Vista previa de la portada' });
  await expect(preview).toHaveCount(0);
  await page.getByRole('button', { name: 'Portada', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Secciones de la portada' })).toHaveCount(0);
  await expect(preview.getByText('Baño y secado')).toBeVisible();
  const previewBooking = preview.locator('a[aria-label="Reservar Baño"]');
  await expect(previewBooking).toBeVisible();
  expect(
    await previewBooking.evaluate((link) => {
      (link as HTMLElement).focus();
      return document.activeElement === link;
    }),
  ).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  const editor = page.getByRole('dialog');
  const apply = () => editor.getByRole('button', { name: 'Aplicar cambio' }).click();
  for (const [label, value] of [
    ['Titular principal', 'Cuidado a su ritmo'],
    ['Nombre público del negocio', 'La Pelu de Lya'],
    ['Primera frase de la franja', 'Cada visita a su ritmo'],
  ]) {
    await preview
      .getByRole('button', { name: `Editar ${label.toLocaleLowerCase('es')}`, exact: true })
      .click();
    if (label === 'Titular principal') {
      await expect(editor.getByLabel(label, { exact: true })).toHaveAccessibleDescription(
        /SEO.*titular principal de la portada/,
      );
    }
    await editor.getByLabel(label, { exact: true }).fill(value);
    await apply();
  }
  await page.getByRole('button', { name: 'Editar metadatos de búsqueda' }).click();
  await expect(
    editor.getByLabel('Título de la página', { exact: true }),
  ).toHaveAccessibleDescription(/SEO.*Google puede mostrarlo/);
  await editor.getByLabel('Título de la página', { exact: true }).fill('Peluquería de Lya');
  await editor.getByLabel('Descripción de la página').fill('Cuidado en cada visita.');
  await apply();
  await preview.locator('.hero').getByRole('button', { name: 'Sustituir logotipo' }).click();
  await editor.getByLabel('Descripción alternativa del logotipo').fill('Nuevo logotipo de Lya');
  await editor.getByLabel('Sustituir logotipo').setInputFiles('public/logo.jpeg');
  await apply();
  await preview.getByRole('button', { name: 'Sustituir foto de filosofía' }).click();
  await editor.getByLabel('Descripción alternativa de la foto').fill('Nueva foto de la peluquería');
  await editor
    .getByLabel('Sustituir foto de filosofía')
    .setInputFiles('public/imagen-landing-page.webp');
  await apply();
  await expect(preview.getByText('Cuidado a su ritmo', { exact: false })).toBeVisible();
  await expect(preview.locator('img[alt="Nuevo logotipo de Lya"]')).toHaveAttribute(
    'src',
    /^blob:/,
  );
  await expect(preview.locator('#filosofia')).toBeVisible();
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(page.getByText('Borrador guardado.')).toBeVisible();
  await expect(preview.locator('img[alt="Nuevo logotipo de Lya"]')).toHaveAttribute(
    'src',
    /^data:image\/webp;base64,UklGR/,
  );
  await expect(preview.locator('img[alt="Nueva foto de la peluquería"]')).toHaveAttribute(
    'src',
    /^data:image\/webp;base64,UklGR/,
  );
  await page.getByRole('button', { name: 'Elegir otra página' }).click();
  await page.getByRole('button', { name: 'Inicio de sesión', exact: true }).click();
  const access = page.getByRole('region', { name: 'Vista previa de inicio de sesión' });
  await access.getByRole('button', { name: 'Editar titular de inicio de sesión' }).click();
  await editor.getByLabel('Titular de inicio de sesión').fill('Tu cuenta en la peluquería');
  await apply();
  await page.getByLabel('Cómo llega el cliente').selectOption('booking');
  await access.getByRole('button', { name: 'Editar titular al venir de reservas' }).click();
  await editor.getByLabel('Titular al venir de reservas').fill('Reserva tu visita');
  await apply();
  await access.getByRole('button', { name: 'Sustituir imagen de acceso y registro' }).click();
  await editor
    .getByLabel('Sustituir imagen de acceso y registro')
    .setInputFiles('public/mascotas-acceso.webp');
  await apply();
  await page.getByRole('button', { name: 'Elegir otra página' }).click();
  await page.getByRole('button', { name: 'Registro de clientes' }).click();
  const registration = page.getByRole('region', { name: 'Vista previa del registro' });
  await page.getByLabel('Paso del registro').selectOption('2');
  await expect(registration.locator('.client-access-card h2')).toHaveText(
    'Paso 2 de 2 · Tu primera mascota',
  );
  await registration.getByRole('button', { name: 'Editar texto de registro' }).click();
  await editor
    .getByLabel('Texto de registro')
    .fill('Añade a tu mascota y prepara su primera cita.');
  await apply();
  await expect(registration.locator('.access-art img')).toHaveAttribute('src', /^blob:/);
  await page.getByRole('button', { name: 'Elegir otra página' }).click();
  await page.getByRole('button', { name: 'Perfil del cliente' }).click();
  const profile = page.getByRole('region', { name: 'Vista previa del perfil' });
  const profileImage = profile.locator('.client-profile-art img');
  await expect(profileImage).toHaveAttribute('src', '/mascota-perfil.webp');
  await profile.getByRole('button', { name: 'Sustituir imagen del perfil' }).click();
  await editor
    .getByLabel('Sustituir imagen del perfil')
    .setInputFiles('public/imagen-landing-page.webp');
  await apply();
  await expect(profileImage).toHaveAttribute('src', /^blob:/);
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(page.getByText('Borrador guardado.')).toBeVisible();
  expect(published).toEqual({});
  await page.getByRole('button', { name: 'Publicar cambios' }).click();
  await expect(page.getByText('Cambios publicados en la web.')).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Cuidado a su ritmo');
  await expect(page.getByRole('link', { name: 'Reservar Baño' })).toBeVisible();
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'La Pelu de Lya, inicio' }),
  ).toBeVisible();
  await expect(page.getByText('Cada visita a su ritmo')).toBeVisible();
  await expect(page).toHaveTitle('Peluquería de Lya');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    'Cuidado en cada visita.',
  );
  await page.goto('/iniciar-sesion');
  await expect(page.getByRole('heading', { name: 'Tu cuenta en la peluquería' })).toBeVisible();
  await page.goto('/reservar');
  await expect(page.getByRole('heading', { name: 'Reserva tu visita' })).toBeVisible();
  await page.getByRole('link', { name: 'Crear una cuenta' }).click();
  await expect(page.getByText('Añade a tu mascota y prepara su primera cita.')).toBeVisible();
  await expect(page.locator('.access-art img')).toHaveAttribute(
    'src',
    /^data:image\/webp;base64,UklGR/,
  );
  const accessImage = await page.locator('.access-art img').getAttribute('src');
  await page.evaluate(() => sessionStorage.setItem('guaupelu-client-session', 'client-test'));
  await page.route('**/api/auth/client/me', (route) =>
    route.fulfill({ json: { name: 'Clara', email: 'clara@example.test', emailVerified: true } }),
  );
  await page.route('**/api/auth/client/pets', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/auth/client/whatsapp-reminders', (route) =>
    route.fulfill({ json: { phone: '', optedIn: false } }),
  );
  await page.goto('/mi-espacio');
  const publicProfileImage = page.locator('.client-profile-art img');
  await expect(publicProfileImage).toHaveAttribute('src', /^data:image\/webp;base64,UklGR/);
  expect(await publicProfileImage.getAttribute('src')).not.toBe(accessImage);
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
  const form = page.locator('.password-form');
  const fields = form.locator('input');
  const activeStep = form.locator('[aria-current="step"]');
  const continueButton = form.getByRole('button', { name: 'Continuar' });
  await expect(fields).toHaveCount(1);
  await expect(activeStep).toContainText('Actual');
  const { stepsBesideField, fillsPanel } = await form.evaluate((element) => {
    const steps = element.querySelector('.password-steps')!.getBoundingClientRect();
    const field = element.querySelector('input')!.getBoundingClientRect();
    const panel = element.closest('.settings-section')!.getBoundingClientRect();
    const container = element.closest('.management-stack')!.getBoundingClientRect();
    return {
      stepsBesideField: steps.right < field.left,
      fillsPanel: Math.abs(panel.width - container.width) < 1,
    };
  });
  const desktop = page.viewportSize()!.width >= 1280;
  expect(stepsBesideField).toBe(desktop);
  if (desktop) expect(fillsPanel).toBe(true);
  await page.getByLabel('Contraseña actual').fill('previous-password');
  await continueButton.click();
  await expect(fields).toHaveCount(1);
  await expect(activeStep).toContainText('Nueva');
  await form.getByRole('button', { name: 'Atrás' }).click();
  await expect(page.getByLabel('Contraseña actual')).toHaveValue('previous-password');
  await continueButton.click();
  await page.getByLabel('Nueva contraseña', { exact: true }).fill('replacement-password');
  await continueButton.click();
  await expect(fields).toHaveCount(1);
  await expect(activeStep).toContainText('Confirmación');
  await page.getByLabel('Repite la nueva contraseña').fill('different-password');
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect(page.getByText('Las contraseñas nuevas no coinciden.')).toBeVisible();
  expect(submitted).toBe(0);

  await page.getByLabel('Repite la nueva contraseña').fill('replacement-password');
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect(page.getByText('Contraseña actualizada.')).toBeVisible();
  await expect(page.getByLabel('Contraseña actual')).toBeEmpty();
  await expect(fields).toHaveCount(1);
  await expect(activeStep).toContainText('Actual');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('pagina, busca y elimina una ficha desde el directorio de clientes', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  const ana = {
    id: 'ana',
    name: 'Ana',
    email: null,
    hasAccount: false,
    pets: [{ id: 'kira-cat', name: 'Kira', species: 'Gato' }],
  };
  const bea = {
    id: 'bea',
    name: 'Bea',
    alias: 'Bea de Luna',
    email: null,
    hasAccount: false,
    phone: '600555222',
    pets: [{ id: 'kira-dog', name: 'Kira', species: 'Perro' }],
  };
  let archived = false;
  await page.route('**/api/management/clients/page?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const q = params.get('q');
    const items =
      q === 'Kira'
        ? [ana, bea]
        : q
          ? archived
            ? []
            : [bea]
          : params.get('page') === '1'
            ? [bea]
            : [ana];
    const total = q ? items.length : archived ? 1 : 2;
    return route.fulfill({
      json: {
        items,
        hasNext: !q && params.get('page') === '0' && !archived,
        totalItems: total,
        totalPages: q === 'Kira' ? 1 : total,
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
    return route.fulfill({
      json: { name: bea.name, alias: bea.alias, phone: bea.phone, notes: '' },
    });
  });
  await page.goto('/gestion/clientes');
  await expect(page.getByRole('link', { name: 'Ver ficha de Ana' })).toBeVisible();
  const anaCard = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: 'Ana', exact: true }) });
  await expect(anaCard.getByText('Alias', { exact: true })).toHaveCount(0);
  if ((page.viewportSize()?.width ?? 0) <= 580) {
    const navigation = page.getByRole('navigation', { name: 'Gestión', exact: true });
    const layout = await navigation.evaluate((nav) => ({
      rows: new Set(Array.from(nav.querySelectorAll('a'), (link) => link.offsetTop)).size,
      scrollable: nav.scrollWidth > nav.clientWidth,
    }));
    expect(layout.rows).toBeGreaterThan(1);
    expect(layout.scrollable).toBe(false);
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
  const beaCard = page.getByRole('article').filter({
    has: page.getByRole('heading', { name: 'Bea de Luna', exact: true }),
  });
  await expect(beaCard.locator('header').getByText('Alias', { exact: true })).toBeVisible();
  await expect(beaCard.locator('.client-card-contact').getByText('Nombre: Bea')).toBeVisible();
  const beaLink = beaCard.getByRole('link', { name: 'Ver ficha de Bea de Luna', exact: true });
  await expect(beaLink).toBeVisible();
  await page.getByLabel('Buscar por nombre, alias, teléfono, correo o mascota').fill('Kira');
  await expect(anaCard.locator('[data-species="Gato"]')).toContainText('Kira');
  await expect(beaCard.locator('[data-species="Perro"]')).toContainText('Kira');
  await expect(topPagination.getByText('Página 1 de 1 · 2 clientes')).toBeVisible();
  await page.getByLabel('Buscar por nombre, alias, teléfono, correo o mascota').fill('de Luna');
  await expect(topPagination.getByText('Página 1 de 1 · 1 cliente')).toBeVisible();
  await expect(bottomPagination.getByRole('button', { name: 'Anterior' })).toBeDisabled();
  await expect(bottomPagination.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
  await beaLink.click();
  await expect(page.getByRole('heading', { name: 'Bea de Luna (Bea)', exact: true })).toBeVisible();
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Bea');
  await expect(page.getByLabel('Alias interno')).toHaveValue('Bea de Luna');
  const profileActions = page.locator('.management-profile-actions');
  await profileActions.getByRole('button', { name: 'Guardar ficha' }).click();
  await expect(page.getByText('Ficha guardada.')).toBeVisible();

  const pets = page.locator('.client-pets-panel');
  await pets.getByRole('button', { name: 'Añadir mascota' }).click();
  const petDialog = page.getByRole('dialog', { name: 'Añadir mascota' });
  await expect(petDialog.getByRole('button', { name: 'Guardar mascota' })).toBeVisible();
  await petDialog.getByRole('button', { name: 'Cerrar' }).click();

  const remove = profileActions.getByRole('button', { name: 'Eliminar cliente' });
  await remove.click();
  const removalDialog = page.getByRole('dialog', { name: /Eliminar la ficha/ });
  await expect(removalDialog.getByText(/Se borrarán definitivamente/)).toBeVisible();
  await removalDialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(remove).toBeFocused();
  await remove.click();
  expect(archived).toBe(false);
  await removalDialog.getByRole('button', { name: 'Confirmar eliminación' }).click();
  await expect(page).toHaveURL(/\/gestion\/clientes$/);
  await expect(page.getByRole('heading', { name: 'Clientes y mascotas' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ficha del cliente' })).toHaveCount(0);
  await expect(page.getByText('No hay coincidencias')).toBeVisible();
  expect(archived).toBe(true);
  await page.goBack();
  await expect(page).toHaveURL(/\/gestion\/clientes$/);
  await expect(page.getByRole('heading', { name: 'Ficha del cliente' })).toHaveCount(0);
});
