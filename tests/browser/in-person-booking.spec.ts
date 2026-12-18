import { expect, test } from '@playwright/test';

test('crea una ficha presencial y reserva para su mascota sin salir de la agenda', async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/public/business', (route) =>
    route.fulfill({
      json: {
        contact: null,
        hours: [],
        services: [{ id: 'bath', name: 'Baño', duration: 45, price: 25, species: ['Perro'] }],
      },
    }),
  );
  const client = {
    id: 'onsite',
    name: 'Ana Pérez',
    email: null,
    hasAccount: false,
    phone: '600123456',
  };
  let pets: { id: string; name: string; species: string; weight: number }[] = [];
  await page.route('**/api/management/clients/page?*', (route) =>
    route.fulfill({ json: { items: pets.length ? [client] : [], hasNext: false } }),
  );
  await page.route('**/api/management/clients', (route) => {
    if (route.request().method() === 'POST') {
      const input = route.request().postDataJSON();
      expect(input).toMatchObject({
        name: client.name,
        phone: client.phone,
        dni: '12345678Z',
        pet: { name: 'Lúa', weight: 12, birthDate: '2022-01-01', approximateBirth: true },
      });
      const pet = { ...input.pet, id: 'lua' };
      pets = [pet];
      return route.fulfill({ status: 201, json: { client, pet } });
    }
    return route.fulfill({ json: pets.length ? [client] : [] });
  });
  await page.route('**/api/management/clients/onsite/pets', (route) => {
    if (route.request().method() === 'POST') {
      const pet = { ...route.request().postDataJSON(), id: 'lola' };
      pets.push(pet);
      return route.fulfill({ status: 201, json: pet });
    }
    return route.fulfill({ json: pets });
  });
  await page.route('**/api/management/appointments/quote?*', (route) =>
    route.fulfill({ json: { price: 25, duration: 45, availableExtras: [] } }),
  );
  await page.route('**/api/management/appointments/availability?*', (route) => {
    const date = new URL(route.request().url()).searchParams.get('date');
    return route.fulfill({ json: [`${date}T11:00:00`] });
  });
  let startsAt = '';
  await page.route('**/api/management/appointments?*', (route) =>
    route.fulfill({
      json: startsAt
        ? [
            {
              id: 'appointment',
              startsAt,
              duration: 45,
              price: 25,
              serviceName: 'Baño',
              petName: 'Lola',
              clientName: 'Ana Pérez',
              status: 'CONFIRMED',
            },
          ]
        : [],
    }),
  );
  await page.route('**/api/management/appointments', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      clientId: 'onsite',
      petId: 'lola',
      serviceId: 'bath',
    });
    startsAt = route.request().postDataJSON().startsAt;
    return route.fulfill({ status: 201 });
  });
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
  await page.goto('/gestion');
  await page.getByRole('button', { name: 'Nueva cita' }).click();
  await page.getByRole('button', { name: 'Nueva ficha de cliente' }).click();
  await page.getByLabel('Nombre del cliente').fill('Ana Pérez');
  await page.getByLabel('Correo electrónico del cliente').fill('ana@example.com');
  await page.getByLabel('Teléfono de contacto').fill('600123456');
  await page.getByLabel('DNI o NIE').fill('12345678Z');
  await page.getByLabel('¿Cómo se llama?').fill('Lúa');
  await page.getByLabel('Peso aproximado (kg)').fill('12');
  const birth = page.getByLabel('Fecha de nacimiento');
  await birth.fill('2999-01-01');
  await expect(birth).toHaveJSProperty('value', '2999-01-01');
  expect(await birth.evaluate((input: HTMLInputElement) => input.checkValidity())).toBe(false);
  await birth.fill('2022-01-01');
  await page.getByLabel('Fecha aproximada').check();
  const breedInput = page.getByLabel('Raza', { exact: true });
  await breedInput.fill('Raza inventada');
  await breedInput.blur();
  await expect(breedInput).toHaveJSProperty(
    'validationMessage',
    'Selecciona una raza de la lista.',
  );
  await breedInput.fill('poodle');
  await page.getByRole('option', { name: 'Caniche' }).click();
  await page.getByLabel('Variedad').selectOption('toy');
  await page.route('**/api/public/breeds/Gato?*', (route) => route.abort());
  await page.locator('#pet-species').click();
  await page.getByRole('option', { name: 'Gato' }).click();
  await expect(page.getByLabel('Raza', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Variedad')).toHaveCount(0);
  await page.route('**/api/public/breeds/Gato?*', (route) => route.fulfill({ json: [] }));
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(page.getByText(/No se pudo cargar el catálogo/)).toHaveCount(0);
  await page.getByLabel('Raza', { exact: true }).fill('Descon');
  await page.getByRole('option', { name: 'Desconocida' }).click();
  await page.locator('#pet-species').click();
  await page.getByRole('option', { name: 'Perro' }).click();
  await page.getByLabel('Peso aproximado (kg)').fill('12');
  await page.getByLabel('Raza', { exact: true }).fill('Mestizo');
  await page.getByRole('button', { name: 'Guardar ficha y mascota' }).click();
  await expect(page.getByRole('combobox', { name: 'Cliente', exact: true })).toContainText(
    'Ana Pérez',
  );
  await expect(page.getByRole('combobox', { name: 'Mascota', exact: true })).toHaveText('Lúa');
  await page.getByRole('button', { name: 'Añadir mascota a este cliente' }).click();
  await page.getByLabel('¿Cómo se llama?').fill('Lola');
  await page.getByLabel('Peso aproximado (kg)').fill('8');
  await page.getByLabel('Fecha de nacimiento').fill('2022-01-01');
  await page.getByLabel('Raza', { exact: true }).fill('Mestizo');
  await page.getByRole('button', { name: 'Guardar mascota', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Mascota', exact: true })).toHaveText('Lola');
  await page.getByRole('combobox', { name: 'Servicio', exact: true }).click();
  await page.getByRole('option', { name: 'Baño · 45 min', exact: true }).click();
  await page.getByRole('combobox', { name: 'Hora de Madrid', exact: true }).click();
  await page.getByRole('option', { name: '11:00', exact: true }).click();
  await expect(page.locator('.agenda-preview')).toContainText('45 min');
  await page.getByRole('button', { name: 'Guardar cita' }).click();
  await expect(page.getByRole('button', { name: /Lola, 11:00, 45 min/ })).toBeVisible();
});

test('da de alta un cliente y su mascota desde el directorio', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/public/business', (route) => route.fulfill({ json: { services: [] } }));
  const client = {
    id: 'onsite',
    name: 'Ana',
    email: 'ana@example.com',
    hasAccount: true,
    phone: '',
    inPersonValidated: true,
  };
  const pet = {
    id: 'lua',
    name: 'Lua',
    species: 'Perro',
    weight: 12,
    breed: '',
    coat: '',
    notes: '',
  };
  await page.route('**/api/management/clients/page?*', (route) =>
    route.fulfill({ json: { items: [], hasNext: false } }),
  );
  await page.route('**/api/management/clients', (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toMatchObject({
      name: client.name,
      email: client.email,
      phone: '600123456',
      dni: '12345678Z',
      pet: { name: pet.name, weight: pet.weight },
    });
    return route.fulfill({ status: 201, json: { client, pet } });
  });
  await page.route('**/api/management/clients/onsite/summary', (route) =>
    route.fulfill({ json: client }),
  );
  await page.route('**/api/management/clients/onsite', (route) => route.fulfill({ json: client }));
  await page.route('**/api/management/clients/onsite/pets', (route) =>
    route.fulfill({ json: [pet] }),
  );

  await page.goto('/gestion/clientes');
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  const form = page.getByRole('dialog', { name: 'Nuevo cliente' });
  await form.getByLabel('Nombre del cliente').fill(client.name);
  await form.getByLabel('Correo electrónico del cliente').fill(client.email);
  await expect(form.getByLabel('Teléfono de contacto')).toHaveAttribute('required', '');
  await form.getByLabel('Teléfono de contacto').fill('600123456');
  await form.getByLabel('DNI o NIE').fill('12345678Z');
  await form.getByLabel(/se llama/).fill(pet.name);
  await form.getByLabel('Peso aproximado (kg)').fill(String(pet.weight));
  await form.getByLabel('Fecha de nacimiento').fill('2022-01-01');
  await form.getByLabel('Raza', { exact: true }).fill('Mestizo');
  await form.getByRole('button', { name: 'Guardar ficha y mascota' }).click();
  await expect(page).toHaveURL(/[?]cliente=onsite$/);
  await expect(page.getByRole('heading', { name: client.name })).toBeVisible();
  await expect(page.getByText(pet.name, { exact: true })).toBeVisible();
});
