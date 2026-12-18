import { expect, test } from '@playwright/test';

test('avisa de las solicitudes antes de eliminar un extra del catálogo', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/public/business', (route) =>
    route.fulfill({ json: { services: [], contact: null } }),
  );
  await page.route('**/api/management/services/page?*', (route) =>
    route.fulfill({ json: { items: [], hasNext: false } }),
  );
  let archived = false;
  await page.route('**/api/management/extras', (route) =>
    route.fulfill({
      json: archived
        ? []
        : [{ id: 'brush', name: 'Cepillado', price: 5, duration: 15, active: true }],
    }),
  );
  await page.route('**/api/management/extras/brush/archive-impact', (route) =>
    route.fulfill({
      json: [{ id: 'pending', petName: 'Milo', startsAt: '2027-01-12T10:00:00', hasEmail: true }],
    }),
  );
  await page.route('**/api/management/extras/brush/archive', (route) => {
    expect(route.request().postDataJSON()).toEqual({ confirmedAppointmentIds: ['pending'] });
    archived = true;
    return route.fulfill({ status: 204 });
  });
  await page.goto('/gestion/servicios');
  await page.getByRole('button', { name: 'Gestionar extras' }).click();
  const remove = page.getByRole('button', { name: 'Eliminar Cepillado' });
  const search = page.getByRole('searchbox', { name: 'Buscar extras' });
  await search.fill('sin resultados');
  await expect(page.getByText('No hay extras que coincidan con la búsqueda.')).toBeVisible();
  await expect(remove).toHaveCount(0);
  await search.fill('CÉPI');
  await expect(remove).toBeVisible();
  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Eliminar «Cepillado»' });
  await expect(dialog.getByText(/Milo.*10:00/)).toBeVisible();
  await expect(dialog.getByText(/por correo el motivo de la cancelación/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Conservar extra' }).click();
  await expect(remove).toBeVisible();
  await remove.click();
  await dialog.getByRole('button', { name: 'Eliminar extra y cancelar citas' }).click();
  await expect(page.getByText('Extra eliminado del catálogo.')).toBeVisible();
  await expect(remove).toHaveCount(0);
});

test('crea un extra de catálogo y lo asigna al crear un servicio', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  const extra = {
    id: 'brush',
    name: 'Cepillado',
    price: 5,
    duration: 15,
    active: true,
    availableOnline: true,
    availableManual: true,
  };
  const inactiveExtra = { id: 'balm', name: 'Bálsamo', price: 4, duration: 5, active: false };
  let savedExtra = false;
  await page.route('**/api/management/extras', (route) => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({
        name: extra.name,
        price: extra.price,
        duration: extra.duration,
        active: extra.active,
        availableOnline: extra.availableOnline,
        availableManual: extra.availableManual,
      });
      savedExtra = true;
      return route.fulfill({ status: 201, json: extra });
    }
    return route.fulfill({ json: savedExtra ? [extra, inactiveExtra] : [] });
  });
  const service = {
    name: 'Baño de prueba',
    description: '',
    price: 25,
    duration: 45,
    species: ['Perro'],
    active: false,
    extraIds: [extra.id],
    knotMinutes: 0,
    bookingMode: 'DIRECT',
    catBookingMode: 'APPROVAL',
    allowDirectAuthorization: false,
    maintenanceBaseId: '',
    maintenanceDays: 35,
    displayOrder: 20,
    featured: true,
    requiresMatchingTariff: false,
  };
  let savedService = false;
  await page.route('**/api/management/services/bath', (route) => {
    expect(route.request().method()).toBe('DELETE');
    savedService = false;
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/management/services/page?*', (route) =>
    route.fulfill({
      json: { items: savedService ? [{ id: 'bath', ...service }] : [], hasNext: false },
    }),
  );
  await page.route('**/api/management/services', (route) => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual(service);
      savedService = true;
      return route.fulfill({ status: 201, json: { id: 'bath', ...service } });
    }
    return route.fulfill({ json: savedService ? [{ id: 'bath', ...service }] : [] });
  });

  await page.goto('/gestion/servicios');
  await expect(page.getByText(/Crea primero los extras/)).toBeVisible();
  const newService = page.getByRole('button', { name: 'Nuevo servicio' });
  const newExtra = page.getByRole('button', { name: 'Nuevo extra' });
  await expect(newService).toBeVisible();
  await expect(newExtra).toHaveCount(0);
  await page.getByRole('button', { name: 'Gestionar extras' }).click();
  await expect(page.getByRole('heading', { name: 'Catálogo de extras' })).toBeVisible();
  await newExtra.click();
  await expect(page.getByRole('heading', { name: 'Nuevo extra' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(newService).toHaveCount(0);
  await page.getByLabel('Nombre del extra').fill(extra.name);
  await page.getByLabel('Precio adicional').fill(String(extra.price));
  await page.getByLabel('Minutos adicionales').fill(String(extra.duration));
  await page.getByLabel('Publicar extra').check();
  await page.getByLabel('Ofrecer en reservas online').check();
  await page.getByRole('button', { name: 'Guardar extra' }).click();
  await expect(page.getByText(extra.name, { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Catálogo de extras' })).toBeVisible();
  const extraAction = await newExtra.boundingBox();
  const extraList = page.getByRole('list', { name: 'Extras del catálogo' });
  const firstRow = await extraList.getByRole('listitem').first().boundingBox();
  if (!extraAction || !firstRow) throw new Error('Falta la acción o el listado de extras.');
  expect(extraAction.y + extraAction.height).toBeLessThan(firstRow.y);
  for (const [name, status] of [
    [extra.name, 'Publicado'],
    [inactiveExtra.name, 'Sin publicar'],
  ]) {
    const row = extraList.getByRole('listitem').filter({ hasText: name });
    await expect(row.getByRole('button', { name: `Editar ${name}` })).toBeVisible();
    await expect(row.getByText(status, { exact: true })).toBeVisible();
  }
  const brushCard = extraList.getByRole('listitem').filter({ hasText: extra.name });
  await expect(brushCard.getByText('Reservas online', { exact: true })).toBeVisible();
  await expect(brushCard.getByText('Reservas manuales', { exact: true })).toBeVisible();
  await expect(brushCard.getByText('+15 min', { exact: true })).toBeVisible();
  await brushCard.getByRole('button', { name: 'Editar Cepillado' }).click();
  await expect(page.getByLabel('Nombre del extra')).toHaveValue(extra.name);
  await expect(page.getByLabel('Ofrecer en reservas online')).toBeChecked();
  await page.getByRole('button', { name: 'Volver a extras', exact: true }).click();
  await page.getByRole('button', { name: 'Volver a servicios' }).click();

  await page.getByRole('button', { name: 'Nuevo servicio' }).click();
  await expect(page.getByRole('heading', { name: 'Nuevo servicio' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const servicePreview = page.getByRole('complementary', { name: 'Vista previa del servicio' });
  await expect(servicePreview.getByText('Servicio sin nombre')).toBeVisible();
  await page.getByLabel('Nombre del servicio').fill(service.name);
  await page.getByLabel('Precio base').fill(String(service.price));
  await page.getByLabel('Duración (minutos)').fill(String(service.duration));
  await expect(servicePreview.getByRole('heading', { name: service.name })).toBeVisible();
  await expect(servicePreview.getByText(/25.*€/)).toBeVisible();
  await expect(servicePreview.getByText('45 min')).toBeVisible();
  await page.getByLabel('Publicar para nuevas reservas').check();
  await expect(servicePreview.getByText('Visible al guardar')).toBeVisible();
  await page.getByLabel('Publicar para nuevas reservas').uncheck();
  await expect(servicePreview.getByText('Sin publicar')).toBeVisible();
  await page.getByLabel('Orden en el catálogo').fill(String(service.displayOrder));
  await page.getByLabel('Cómo se reserva para gatos').selectOption(service.catBookingMode);
  await page.getByLabel('Destacar en portada al publicar').check();
  const picker = page.getByRole('combobox', { name: 'Añadir extra' });
  const selected = page.getByRole('list', { name: 'Extras añadidos' });
  await picker.click();
  await page.getByRole('option', { name: /Cepillado/ }).click();
  await picker.click();
  await expect(page.getByRole('option', { name: /Cepillado/ })).toHaveCount(0);
  await page.getByRole('option', { name: /Bálsamo.*Sin publicar/ }).click();
  await expect(selected.getByRole('listitem')).toHaveCount(2);
  await selected.getByRole('button', { name: 'Quitar Bálsamo' }).click();
  await page.getByRole('button', { name: 'Guardar servicio' }).click();
  await expect(page.getByText('Servicio guardado.')).toBeVisible();

  await page.getByRole('button', { name: 'Editar servicio' }).click();
  await expect(page.getByLabel('Orden en el catálogo')).toHaveValue('20');
  await expect(page.getByLabel('Cómo se reserva para gatos')).toHaveValue('APPROVAL');
  await expect(page.getByLabel('Destacar en portada al publicar')).toBeChecked();
  await expect(selected.getByRole('listitem')).toHaveCount(1);
  await expect(selected.getByText(extra.name, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Eliminar servicio' }).click();
  await expect(page.getByText(/Se conservará el historial de citas/)).toBeVisible();
  expect(savedService).toBe(true);
  await page.getByRole('button', { name: 'Confirmar eliminación' }).click();
  await expect(page.getByText('Servicio eliminado del catálogo.')).toBeVisible();
  await expect(page.getByRole('heading', { name: service.name })).toHaveCount(0);
});

test('mantiene las tarjetas de servicios a la misma altura con textos largos', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  const service = {
    name: 'Baño',
    description: 'Baño y secado.',
    price: 25,
    duration: 45,
    species: ['Perro'],
    active: true,
  };
  const longName = 'Baño completo con cepillado, secado y arreglo del manto';
  await page.route('**/api/management/services/page?*', (route) =>
    route.fulfill({
      json: {
        hasNext: false,
        totalItems: 4,
        totalPages: 1,
        items: [
          { ...service, id: 'bath' },
          { ...service, id: 'cut', name: 'Corte' },
          { ...service, id: 'dry', name: 'Secado', description: '' },
          {
            ...service,
            id: 'full',
            name: longName,
            description: 'Servicio de peluquería con cuidado adaptado al manto. '.repeat(8),
            species: ['Perro', 'Gato'],
          },
        ],
      },
    }),
  );
  await page.goto('/gestion/servicios');
  await expect(page.getByRole('heading', { name: 'Servicios y tarifas', level: 1 })).toBeVisible();
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(4);
  for (const position of ['superior', 'inferior']) {
    const pagination = page.getByRole('navigation', {
      name: `Paginación de servicios ${position}`,
    });
    const previous = pagination.getByRole('button', { name: 'Anterior' });
    const next = pagination.getByRole('button', { name: 'Siguiente' });
    await expect(pagination.getByText('Página 1 de 1 · 4 servicios')).toBeVisible();
    await expect(previous).toBeDisabled();
    await expect(next).toBeDisabled();
    expect((await previous.boundingBox())?.y).toBe((await next.boundingBox())?.y);
  }
  const topPagination = page.getByRole('navigation', { name: 'Paginación de servicios superior' });
  const bottomPagination = page.getByRole('navigation', {
    name: 'Paginación de servicios inferior',
  });
  const top = (await topPagination.boundingBox())!;
  const bottom = (await bottomPagination.boundingBox())!;
  const grid = (await page.locator('.service-catalog-grid').boundingBox())!;
  expect(grid.y - (top.y + top.height)).toBeGreaterThanOrEqual(16);
  expect(bottom.y - (grid.y + grid.height)).toBeGreaterThanOrEqual(16);
  const heights = await cards.evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().height),
  );
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
  const title = page.getByRole('heading', { name: longName });
  await expect(title).toHaveAttribute('title', longName);
  expect(await title.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
});

test('configura un servicio por tarifas y guarda una nueva tarifa desactivada', async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  let requiresMatchingTariff = false;
  await page.route('**/api/public/breeds/Perro?*', (route) =>
    route.fulfill({
      json: [
        {
          id: 'poodle',
          name: 'Caniche',
          aliases: 'Poodle',
          varieties: ['Toy'],
          varietyIds: ['toy'],
        },
      ],
    }),
  );
  await page.route('**/api/management/services', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/management/extras', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/management/services/bath', (route) => {
    expect(route.request().method()).toBe('PUT');
    expect(route.request().postDataJSON()).toMatchObject({ requiresMatchingTariff: true });
    requiresMatchingTariff = true;
    return route.fulfill({ status: 200, json: {} });
  });
  await page.route('**/api/management/services/page?*', (route) =>
    route.fulfill({
      json: {
        hasNext: false,
        items:
          new URL(route.request().url()).searchParams.get('q') === 'sin resultados'
            ? []
            : [
                {
                  id: 'bath',
                  name: 'Baño',
                  description: '',
                  price: 25,
                  duration: 45,
                  requiresMatchingTariff,
                  species: ['Perro'],
                  active: true,
                },
              ],
      },
    }),
  );
  let saved: object | undefined;
  await page.route('**/api/management/services/bath/variants/variant', (route) => {
    if (route.request().method() === 'PUT') {
      saved = route.request().postDataJSON();
      expect(saved).toMatchObject({ coats: ['Largo'], breeds: [{ breed: 'Mestizo' }], price: 35 });
      return route.fulfill({ status: 204 });
    }
    expect(route.request().method()).toBe('DELETE');
    saved = undefined;
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/management/services/bath/variants', (route) => {
    if (route.request().method() === 'POST') {
      saved = route.request().postDataJSON();
      expect(saved).toMatchObject({
        minWeight: 10,
        maxWeight: 25,
        price: 30,
        priceMax: 38,
        coats: ['Largo', 'Rizado'],
        breeds: [{ breed: 'Caniche', varietyId: 'toy' }, { breed: 'Mestizo' }],
        duration: 60,
        active: false,
      });
      return route.fulfill({ status: 201 });
    }
    return route.fulfill({ json: saved ? [{ id: 'variant', rule: saved }] : [] });
  });
  await page.goto('/gestion/servicios');
  const serviceSearch = page.getByRole('searchbox', { name: 'Buscar servicios' });
  await serviceSearch.fill('sin resultados');
  await expect(page.getByText('No hay servicios que coincidan con la búsqueda.')).toBeVisible();
  await serviceSearch.clear();
  await page.getByRole('button', { name: 'Editar servicio' }).click();
  await page.getByLabel('Usar solo tarifas por peso, manto o raza').check();
  await expect(page.getByLabel('Precio base (€)')).toHaveCount(0);
  await page.getByRole('button', { name: 'Guardar servicio' }).click();
  await expect(page.getByText('Precio y duración según la tarifa de la mascota')).toBeVisible();
  await page.getByRole('button', { name: 'Tarifas por mascota' }).click();
  await expect(
    page.getByText(/La reserva aplica automáticamente la tarifa publicada/),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cargar ejemplo' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Nueva tarifa' }).click();
  const coat = page.locator('.tariff-coats summary');
  await coat.click();
  await page.getByRole('checkbox', { name: 'Largo', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Rizado', exact: true }).check();
  await coat.click();
  await expect(page.getByLabel('Publicar tarifa')).not.toBeChecked();
  expect(saved).toBeUndefined();
  await page.getByLabel('Nombre de la tarifa').fill('Tramo largo');
  await page.getByLabel('Desde (kg, incluido)').fill('10');
  await page.getByLabel('Hasta (kg, excluido)').fill('25');
  await page.getByLabel('Precio (€)', { exact: true }).fill('30');
  await page.getByLabel('Precio máximo (€)').fill('38');
  await page.getByLabel('Duración (minutos)', { exact: true }).fill('60');
  await page.route('**/api/management/services/bath/variants/simulate', (route) => {
    const body = route.request().postDataJSON();
    expect(body.online).toBe(true);
    expect(body.draft).toMatchObject({
      priority: 10,
      coats: ['Largo', 'Rizado'],
      breeds: [{ breed: 'Caniche', breedId: 'poodle', varietyId: 'toy' }, { breed: 'Mestizo' }],
    });
    return route.fulfill({
      json: {
        published: null,
        proposed: {
          price: 30,
          priceMax: 38,
          duration: 60,
          variantName: 'Tramo largo',
          requiresApproval: true,
        },
        matches: ['Tramo largo', 'General'],
        extras: [],
      },
    });
  });

  const breed = page.getByRole('combobox', { name: 'Raza', exact: true });
  await breed.first().fill('Caniche');
  await page.getByRole('option', { name: 'Caniche', exact: true }).click();
  await page.getByRole('combobox', { name: 'Variedad', exact: true }).selectOption('toy');
  await page.getByRole('button', { name: 'Añadir raza', exact: true }).click();
  await breed.fill('Caniche');
  await page.getByRole('option', { name: 'Caniche', exact: true }).click();
  await page.getByRole('button', { name: 'Añadir raza', exact: true }).click();
  await expect(page.getByText(/Esta raza o variedad ya está incluida/)).toBeVisible();
  await breed.fill('Mestizo');
  await expect(page.getByText(/Esta raza o variedad ya está incluida/)).toHaveCount(0);
  await page.getByText('Simular antes de publicar').click();
  await page.getByLabel('Canal de reserva').selectOption('online');
  await page.getByLabel('Manto de prueba').selectOption('Largo');
  await page.getByLabel('Raza de prueba').fill('Mestizo');
  await page.getByLabel(/Hueco libre de prueba/).fill('59');
  await page.getByRole('button', { name: 'Comparar tarifas' }).click();
  await expect(page.getByText('Requiere aprobación de Nazaret.')).toBeVisible();
  await expect(page.getByText(/Hay varias coincidencias/)).toBeVisible();
  await expect(page.getByText(/Con el borrador: Tramo largo/)).toBeVisible();
  await expect(page.getByText(/Tiempo adicional necesario: 1 min/)).toBeVisible();
  expect(saved).toBeUndefined();
  await page.getByLabel('Peso de prueba (kg)').fill('25');
  await expect(page.getByText(/Con el borrador:/)).toHaveCount(0);

  await page.getByText('Simular antes de publicar').click();
  await page.getByRole('button', { name: 'Guardar tarifa' }).click();
  await expect(page.getByText('Tramo largo')).toBeVisible();
  await expect(page.getByText(/Prioridad 10/)).toBeVisible();
  await expect(page.getByText('Desactivada')).toBeVisible();
  await page.getByRole('button', { name: 'Editar Tramo largo' }).click();
  await page.getByRole('button', { name: /Quitar Caniche/ }).click();
  await coat.click();
  await page.getByRole('checkbox', { name: 'Rizado', exact: true }).uncheck();
  await page.getByLabel('Precio (€)', { exact: true }).fill('35');
  await page.getByRole('button', { name: 'Guardar tarifa' }).click();
  const search = page.getByRole('searchbox', { name: 'Buscar tarifas' });
  await search.fill('sin resultados');
  await expect(page.getByText('No hay tarifas que coincidan con la búsqueda.')).toBeVisible();
  await search.fill('LÁRGO 25');
  await expect(page.getByRole('heading', { name: 'Tramo largo' })).toBeVisible();
  await page.getByRole('button', { name: 'Eliminar Tramo largo' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/Las citas ya reservadas conservan/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Volver' }).click();
  await expect(page.getByRole('heading', { name: 'Tramo largo' })).toBeVisible();
  await page.getByRole('button', { name: 'Eliminar Tramo largo' }).click();
  await dialog.getByRole('button', { name: 'Confirmar eliminación' }).click();
  await expect(page.getByText('Se ha eliminado «Tramo largo».')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tramo largo' })).toHaveCount(0);
});

test('guarda una cita con un hueco de la API y la recupera al recargar', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  const client = { id: 'client', name: 'Ana', alias: 'Ana de Milo', email: 'ana@example.test' };
  let inPersonValidated = false;
  await page.route('**/api/management/clients/page?*', (route) => {
    const q = new URL(route.request().url()).searchParams.get('q');
    return route.fulfill({ json: { items: q === 'Ana' ? [client] : [], hasNext: !q } });
  });
  await page.route('**/api/management/clients/client/summary', (route) =>
    route.fulfill({ json: { ...client, inPersonValidated } }),
  );
  await page.route('**/api/management/clients/client/in-person-validation', (route) => {
    expect(route.request().method()).toBe('PUT');
    inPersonValidated = true;
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/management/clients/client', (route) =>
    route.fulfill({ json: { name: 'Ana', phone: '+34 600 123 456', notes: 'Nota privada' } }),
  );
  await page.route('**/api/management/clients/client/pets', (route) =>
    route.fulfill({
      json: [{ id: 'pet', name: 'Milo', species: 'Perro', weight: 10, coat: 'Corto' }],
    }),
  );
  let birthDate = '2021-01-01';
  await page.route('**/api/management/clients/client/pets/pet/details', (route) => {
    if (route.request().method() === 'PUT') birthDate = route.request().postDataJSON().birthDate;
    return route.fulfill({ json: { birthDate, healthNotes: 'Piel sensible' } });
  });
  await page.route('**/api/management/clients/client/pets/pet/history', (route) =>
    route.fulfill({
      json: [
        {
          id: 'past',
          startsAt: '2026-06-12T10:00:00',
          serviceName: 'Baño anterior',
          status: 'ATTENDED',
          duration: 45,
          price: 25,
        },
      ],
    }),
  );
  let authorizedDuration: number | null = null;
  await page.route('**/api/management/services/pet-authorizations/pet', (route) =>
    route.fulfill({
      json: [{ serviceId: 'stripping', name: 'Stripping', duration: authorizedDuration }],
    }),
  );
  await page.route('**/api/management/services/pet-authorizations/pet/stripping', (route) => {
    expect(route.request().method()).toBe('PUT');
    expect(route.request().postDataJSON()).toEqual({ duration: 90 });
    authorizedDuration = 90;
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/public/business', (route) =>
    route.fulfill({
      json: {
        hours: [],
        contact: null,
        services: [{ id: 'bath', name: 'Baño', duration: 45, price: 25, species: ['Perro'] }],
      },
    }),
  );
  let startsAt = '';
  let rescheduleAttempts = 0;
  await page.route('**/api/management/appointments/availability?*', (route) => {
    const date = new URL(route.request().url()).searchParams.get('date');
    return route.fulfill({ json: [`${date}T10:00:00`] });
  });
  await page.route('**/api/management/appointments/quote?*', (route) => {
    const extra = { id: 'extra', name: 'Cepillado extra', price: 7.5, duration: 15, active: true };
    const selected = new URL(route.request().url()).searchParams.has('extraIds');
    return route.fulfill({
      json: {
        price: selected ? 32.5 : 25,
        priceMax: selected ? 40 : 32.5,
        variantName: 'Manto corto',
        duration: selected ? 60 : 45,
        availableExtras: [extra],
      },
    });
  });
  await page.route('**/api/management/appointments**', (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname.endsWith('/plan')) return route.fulfill({ json: [] });
    if (pathname.endsWith('/reschedule/availability')) {
      const date = new URL(request.url()).searchParams.get('date');
      return route.fulfill({ json: [`${date}T11:00:00`] });
    }
    if (pathname.endsWith('/reschedule') && request.method() === 'PUT') {
      expect(request.postDataJSON()).toEqual({
        expectedStart: startsAt,
        reason: 'Cambio de turno',
        startsAt: `${startsAt.slice(0, 10)}T11:00:00`,
      });
      if (++rescheduleAttempts === 1) return route.fulfill({ status: 409 });
      startsAt = request.postDataJSON().startsAt;
      return route.fulfill({ status: 204 });
    }
    if (/\/(availability|quote)$/.test(new URL(request.url()).pathname)) return route.fallback();
    if (request.method() === 'POST') {
      expect(request.headers().authorization).toBe('Bearer owner-test');
      expect(request.postDataJSON()).toMatchObject({
        clientId: 'client',
        petId: 'pet',
        serviceId: 'bath',
        extraIds: ['extra'],
        expectedPrice: 32.5,
        expectedDuration: 60,
        expectedPriceMax: 40,
      });
      startsAt = request.postDataJSON().startsAt;
      return route.fulfill({ status: 201 });
    }
    return route.fulfill({
      json: startsAt
        ? [
            {
              id: 'appointment',
              startsAt,
              duration: 60,
              price: 32.5,
              serviceName: 'Baño',
              petName: 'Milo',
              clientName: 'Ana de Milo',
              clientRegisteredName: 'Ana',
              clientId: 'client',
              petId: 'pet',
              clientPhone: '600 123 456',
              extraNames: ['Cepillado extra'],
              variantName: 'Manto corto',
              priceMax: 40,
              status: 'CONFIRMED',
              canRecordAttendance: false,
            },
          ]
        : [],
    });
  });

  await page.goto('/gestion');
  await page.getByRole('button', { name: 'Nueva cita' }).click();
  const choose = async (field: string, option: string) => {
    await page.getByRole('combobox', { name: field, exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  await page.getByLabel('Buscar cliente por nombre, alias, teléfono, correo o mascota').fill('Ana');
  await expect(page.getByText('No hay clientes que coincidan con la búsqueda.')).toHaveCount(0);
  await choose('Cliente', 'Ana de Milo (Ana) · ana@example.test');
  await choose('Mascota', 'Milo');
  await choose('Servicio', 'Baño · 45 min');
  await expect(page.getByText('Variante aplicada: Manto corto')).toBeVisible();
  await page.getByLabel(/Cepillado extra/).check();
  await choose('Hora de Madrid', '10:00');
  await page.getByRole('button', { name: 'Guardar cita' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const appointment = page.getByRole('button', { name: /Milo, 10:00, 60 min/ });
  await expect(appointment).toBeVisible();
  await page.reload();
  await appointment.click();
  await expect(page.getByRole('dialog').getByText('Extras: Cepillado extra')).toBeVisible();
  await expect(
    page.getByRole('dialog').getByRole('link', { name: 'Perfil del cliente Ana de Milo (Ana)' }),
  ).toHaveAttribute('href', '/gestion/clientes?cliente=client');
  await page.getByRole('button', { name: 'Preparar recordatorio' }).click();
  const reminder = await page
    .getByRole('link', { name: 'Revisar y enviar en WhatsApp' })
    .getAttribute('href');
  expect(reminder).toContain('https://wa.me/34600123456?text=');
  expect(decodeURIComponent(reminder ?? '')).toContain('la cita de Milo para Baño');
  expect(decodeURIComponent(reminder ?? '')).toContain('10:00 (hora de Madrid)');
  await page.getByRole('button', { name: 'Cambiar fecha u hora' }).click();
  await choose('Nueva hora de Madrid', '11:00');
  await page.getByLabel('Motivo del cambio').fill('Cambio de turno');
  await page.getByRole('button', { name: 'Confirmar cambio' }).click();
  await expect(page.getByText(/No se pudo reprogramar/)).toBeVisible();
  await expect(page.getByRole('dialog').getByText(/· 10:00$/)).toBeVisible();
  await choose('Nueva hora de Madrid', '11:00');
  await page.getByRole('button', { name: 'Confirmar cambio' }).click();
  await expect(page.getByText('Cita reprogramada.')).toBeVisible();
  await expect(appointment).toHaveCount(0);
  await page.getByRole('button', { name: /Milo, 11:00, 60 min/ }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Ficha de Milo' }).click();
  await expect(page.getByText('Baño anterior')).toBeVisible();
  const authorizations = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'Autorizaciones de reserva' }),
  });
  await authorizations.getByLabel('Servicio', { exact: true }).selectOption('stripping');
  await authorizations.getByLabel('Duración en minutos (0 para pedir aprobación)').fill('90');
  await authorizations.getByRole('button', { name: 'Guardar autorización' }).click();
  await expect(authorizations.getByText('Autorización guardada.')).toBeVisible();
  await page.getByLabel('Fecha de nacimiento').fill('2020-01-01');
  await page.getByRole('button', { name: 'Guardar ficha' }).click();
  await expect(page.getByText('Ficha guardada.')).toBeVisible();
  await page.reload();
  await authorizations.getByLabel('Servicio', { exact: true }).selectOption('stripping');
  await expect(
    authorizations.getByLabel('Duración en minutos (0 para pedir aprobación)'),
  ).toHaveValue('90');
  await expect(page.getByLabel('Fecha de nacimiento')).toHaveValue('2020-01-01');
  await page.getByRole('link', { name: 'Volver a la ficha de Ana de Milo (Ana)' }).click();
  await expect(page.getByRole('link', { name: 'Abrir WhatsApp' })).toHaveAttribute(
    'href',
    'https://wa.me/34600123456',
  );
  const validation = page.getByRole('button', { name: 'Validar cliente' });
  const profile = page.getByRole('heading', { name: 'Ficha del cliente' });
  expect((await validation.boundingBox())!.y).toBeLessThan((await profile.boundingBox())!.y);
  await validation.click();
  await expect(
    page.getByText('Cuenta validada. Puede reservar más de una cita futura.'),
  ).toBeVisible();
  const petProfile = page.getByRole('link', { name: 'Ver ficha de Milo' });
  await expect(petProfile).toHaveClass(/button-primary/);
  await petProfile.click();
  await expect(page.getByRole('heading', { name: 'Milo', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Historial de citas' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    (await page.viewportSize())!.width,
  );
});
