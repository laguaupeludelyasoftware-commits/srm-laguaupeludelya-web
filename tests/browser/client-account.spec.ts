import { expect, test } from '@playwright/test';

test('separa las próximas citas del historial y permite cancelar desde la ficha', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2027-01-11T09:00:00+01:00'));
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-client-session', 'client-test'));
  const appointment = {
    duration: 45,
    price: 25,
    serviceName: 'Baño',
    petName: 'Milo',
    canCancel: true,
    cancellationHours: 8,
  };
  let cancelled = false;
  await page.route('**/api/auth/client/me', (route) =>
    route.fulfill({ json: { name: 'Clara', email: 'clara@example.test', emailVerified: true } }),
  );
  await page.route('**/api/public/business', (route) => route.fulfill({ json: { services: [] } }));
  await page.route('**/api/auth/client/pets', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/auth/client/appointments', (route) =>
    route.fulfill({
      json: [
        {
          ...appointment,
          id: 'past',
          startsAt: '2027-01-09T10:00:00',
          serviceName: 'Corte',
          status: 'ATTENDED',
          canCancel: false,
        },
        {
          ...appointment,
          id: 'next',
          startsAt: '2027-01-12T10:00:00',
          status: cancelled ? 'CANCELLED_ON_TIME' : 'PENDING',
          canCancel: !cancelled,
        },
      ],
    }),
  );
  await page.route('**/api/auth/client/appointments/next/cancel', (route) => {
    expect(route.request().method()).toBe('POST');
    cancelled = true;
    return route.fulfill({ status: 204 });
  });
  await page.goto('/reservar?seccion=citas');
  const upcoming = page.getByRole('region', { name: 'Próximas citas' });
  const history = page.getByRole('region', { name: 'Historial' });
  await expect(upcoming.getByText('Pendiente de aprobación')).toBeVisible();
  await expect(history.getByRole('article').getByText('Realizada')).toBeVisible();
  await upcoming.getByRole('button', { name: 'Cancelar cita' }).click();
  await upcoming.getByRole('button', { name: 'Conservar cita' }).click();
  expect(cancelled).toBe(false);
  await upcoming.getByRole('button', { name: 'Cancelar cita' }).click();
  await upcoming.getByRole('button', { name: 'Confirmar cancelación' }).click();
  await expect(upcoming.getByText('No tienes próximas citas.')).toBeVisible();
  await expect(history.getByRole('article').getByText('Cancelada en plazo')).toBeVisible();
});

test('gestiona las mascotas desde sus fichas en el perfil', async ({ page }) => {
  const dog = {
    id: 'milo',
    name: 'Milo',
    species: 'Perro',
    breed: 'Mestizo',
    weight: 6,
    coat: 'Corto',
    activeAppointment: true,
  };
  const cat = {
    id: 'nube',
    name: 'Nube',
    species: 'Gato',
    breed: 'Europeo',
    weight: 4,
    coat: 'Corto',
  };
  const third = { ...cat, id: 'lua', name: 'Lúa' };
  let pets = [dog, cat, third];
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-client-session', 'client-test'));
  await page.route('**/api/auth/client/me', (route) =>
    route.fulfill({ json: { name: 'Clara', email: 'clara@example.test', emailVerified: true } }),
  );
  await page.route('**/api/auth/client/pets', (route) => route.fulfill({ json: pets }));
  await page.route('**/api/auth/client/pets/nube', (route) => {
    expect(route.request().method()).toBe('DELETE');
    pets = [dog, third];
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/auth/client/whatsapp-reminders', (route) =>
    route.fulfill({ json: { phone: '', optedIn: false } }),
  );
  await page.goto('/mi-espacio');
  await expect(page.getByRole('link', { name: 'Solicitar cita' })).toBeVisible();
  const addPet = page.getByRole('button', { name: 'Añadir mascota' });
  await expect(addPet).toBeDisabled();
  await expect(
    page.getByText('Se ha alcanzado el límite de 3 mascotas de esta cuenta.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar a Milo' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Eliminar a Milo' })).toBeDisabled();
  await page.getByRole('button', { name: 'Editar a Nube' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Eliminar a Nube' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar mascota' }).click();
  await expect(page.getByText('Mascota eliminada.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nube' })).toHaveCount(0);
  await expect(addPet).toBeEnabled();
});

test('desactiva el reenvío hasta que transcurre la espera indicada por el servidor', async ({
  page,
}) => {
  await page.clock.install();
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-client-session', 'client-test'));
  let attempts = 0;
  await page.route('**/api/auth/client/me', (route) =>
    route.fulfill({ json: { name: 'Clara', email: 'clara@example.test', emailVerified: false } }),
  );
  await page.route('**/api/auth/client/email/resend', (route) => {
    attempts++;
    return route.fulfill({ status: 429, headers: { 'Retry-After': '180' } });
  });
  await page.goto('/verificar-correo/pendiente');
  await page.getByRole('button', { name: 'Reenviar enlace' }).click();
  await expect(page.getByRole('button', { name: /Reenviar en/ })).toBeDisabled();
  await page.clock.fastForward(181_000);
  await expect(page.getByRole('button', { name: 'Reenviar enlace' })).toBeEnabled();
  expect(attempts).toBe(1);
});

test('confirma el correo desde el enlace y desbloquea la reserva', async ({ page }) => {
  let verified = false;
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-client-session', 'client-test'));
  await page.route('**/api/auth/client/me', (route) =>
    route.fulfill({
      json: {
        name: 'Clara',
        email: 'clara@example.com',
        emailVerified: verified,
        inPersonValidated: false,
      },
    }),
  );
  await page.route('**/api/public/business', (route) => route.fulfill({ json: { services: [] } }));
  await page.route('**/api/auth/client/pets', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/auth/client/appointments', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/auth/client/email/verify', (route) => {
    expect(route.request().postDataJSON()).toEqual({ token: 'verification-token' });
    verified = true;
    return route.fulfill({ status: 204 });
  });
  await page.goto('/reservar');
  await expect(
    page.getByText('Abre el enlace que te enviamos por correo para poder solicitar una cita.'),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Añade tu primera mascota' })).toHaveCount(0);
  await page.goto('/verificar-correo?token=verification-token');
  await expect(page.getByRole('heading', { name: '¡Tu cuenta está verificada!' })).toBeVisible();
  await expect(page).toHaveURL(/\/verificar-correo$/);
  await expect(page).toHaveURL(/\/mi-espacio$/, { timeout: 8000 });
  await expect(page.getByRole('heading', { name: 'Hola, Clara' })).toBeVisible();
});

test('avisa de que el enlace no es válido y vuelve a la portada', async ({ page }) => {
  await page.route('**/api/auth/client/email/verify', (route) => route.fulfill({ status: 422 }));
  await page.goto('/verificar-correo?token=expired');
  await expect(
    page.getByText('El enlace ha caducado o no es válido.', { exact: false }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/$/, { timeout: 8000 });
});

test('establece la primera contraseña y entra en la cuenta creada en peluquería', async ({
  page,
}) => {
  const email = 'ana@example.com';
  const password = 'first-password';
  await page.route('**/api/auth/client/access', (route) => {
    expect(route.request().postDataJSON()).toEqual({ email });
    return route.fulfill({ json: { requiresCode: true } });
  });
  await page.route('**/api/auth/client/activate', (route) => {
    expect(route.request().postDataJSON()).toEqual({ email, password, code: '123456' });
    return route.fulfill({ json: { token: 'activated-client' } });
  });
  await page.route('**/api/auth/client/me', (route) =>
    route.fulfill({ json: { name: 'Ana', email, emailVerified: false, inPersonValidated: true } }),
  );
  await page.route('**/api/auth/client/pets', (route) =>
    route.fulfill({ json: [{ id: 'lua', name: 'Lúa', species: 'Perro', weight: 12 }] }),
  );
  await page.goto('/iniciar-sesion');
  await expect(page.getByLabel('Contraseña', { exact: true })).toHaveCount(0);
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByLabel('Correo electrónico')).toHaveCount(0);
  await expect(page.getByLabel('Contraseña', { exact: true })).toHaveCount(0);
  await page.getByLabel('Código de activación').fill('123456');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Guardar contraseña y entrar' }).click();
  await expect(page).toHaveURL(/\/mi-espacio$/);
  await expect(page.getByRole('heading', { name: 'Hola, Ana' })).toBeVisible();
  await expect(page.getByText('Verificación de correo pendiente.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lúa' })).toHaveCount(0);
});

test('filtra el historial y repite con la tarifa y los horarios actuales', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-11T09:00:00+01:00'));
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-client-session', 'client-test'));
  await page.route('**/api/auth/client/me', (route) =>
    route.fulfill({
      json: {
        name: 'Ana',
        email: 'ana@example.test',
        emailVerified: true,
        inPersonValidated: true,
      },
    }),
  );
  await page.route('**/api/auth/client/pets', (route) =>
    route.fulfill({
      json: [{ id: 'pet', name: 'Milo', species: 'Perro', weight: 12, coat: 'Largo' }],
    }),
  );
  await page.route('**/api/public/business', (route) =>
    route.fulfill({
      json: {
        contact: null,
        services: [{ id: 'bath', name: 'Baño', price: 35, duration: 60, species: ['Perro'] }],
      },
    }),
  );
  const previous = {
    id: 'previous',
    petId: 'pet',
    petName: 'Milo',
    serviceId: 'bath',
    serviceName: 'Baño',
    startsAt: '2026-12-01T10:00:00',
    price: 20,
    duration: 30,
    status: 'ATTENDED',
    canCancel: false,
  };
  await page.route('**/api/auth/client/appointments', (route) =>
    route.fulfill({
      json: [
        { ...previous, finalPrice: 23, recommendation: 'Cepillar el manto' },
        { ...previous, id: 'other', petId: 'other', petName: 'Luna', status: 'ABSENT' },
      ],
    }),
  );
  await page.route('**/api/auth/client/appointments/quote?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get('petId')).toBe('pet');
    expect(params.get('serviceId')).toBe('bath');
    return route.fulfill({
      json: { price: 35, duration: 60, variantName: 'Manto largo', availableExtras: [] },
    });
  });
  await page.route('**/api/auth/client/appointments/availability?*', (route) =>
    route.fulfill({
      json:
        new URL(route.request().url()).searchParams.get('date') === '2027-01-12'
          ? ['2027-01-12T12:30:00']
          : [],
    }),
  );
  await page.goto('/reservar?seccion=citas');
  const history = page.getByRole('region', { name: 'Historial' });
  await expect(history).toContainText('Cepillar el manto');
  await expect(history).toContainText(/Precio final: 23/);
  await history.getByLabel('Mascota').selectOption('pet');
  await history.getByLabel('Estado').selectOption('ABSENT');
  await expect(history).toContainText('No hay citas con estos filtros.');
  await history.getByLabel('Estado').selectOption('ATTENDED');
  await history.getByRole('button', { name: 'Volver a reservar' }).click();
  await expect(page.getByRole('radio', { name: /Milo/ })).toBeChecked();
  const next = page.getByRole('button', { name: 'Continuar' });
  await next.click();
  await expect(page.getByRole('radio', { name: 'Baño' })).toBeChecked();
  await next.click();
  await expect(
    page.getByRole('region', { name: 'Tarifa y extras' }).getByRole('status'),
  ).toContainText(/35.*60 min/);
  await next.click();
  await page.getByRole('button', { name: /martes, 12 de enero/ }).click();
  await expect(page.getByRole('radio', { name: '12:30' })).not.toBeChecked();
  await expect(page.getByRole('radio', { name: '10:00' })).toHaveCount(0);
});

test('reserva por pasos y conserva las selecciones al volver atrás', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-11T09:00:00+01:00'));
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-client-session', 'client-test'));
  await page.route('**/api/auth/client/me', (route) =>
    route.fulfill({
      json: {
        name: 'Clara',
        email: 'clara@example.test',
        emailVerified: true,
        inPersonValidated: false,
      },
    }),
  );
  const pet = { id: 'pet', name: 'Milo', species: 'Perro', weight: 6, coat: 'No lo sé' };
  await page.route('**/api/auth/client/pets', (route) => {
    expect(route.request().method()).toBe('GET');
    return route.fulfill({ json: [pet] });
  });
  await page.route('**/api/public/business', (route) =>
    route.fulfill({
      json: {
        contact: { phone: '+34 600 123 456' },
        services: [
          ...Array.from({ length: 5 }, (_, index) => ({
            id: `service-${index + 1}`,
            name: `Servicio ${index + 1}`,
            species: ['Perro'],
            price: 20,
            duration: 30,
          })),
          { id: 'consultation', name: 'Consulta', species: ['Perro'], bookingMode: 'CONTACT' },
          {
            id: 'bath',
            name: 'Baño',
            species: ['Perro'],
            price: 60,
            duration: 90,
            requiresMatchingTariff: true,
          },
        ],
      },
    }),
  );
  const startsAt = '2027-01-12T10:00:00';
  let booked = false;
  await page.route('**/api/auth/client/appointments/quote?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('serviceId') === 'service-1') {
      return route.fulfill({
        status: 422,
        json: { message: 'No hay una tarifa publicada que coincida con esta mascota.' },
      });
    }
    const withExtra = params.has('extraIds', 'brush');
    const extras = [{ id: 'brush', name: 'Cepillado', price: 5, duration: 10, active: true }];
    if (params.get('serviceId') === 'service-2') {
      return route.fulfill({
        json: {
          price: withExtra ? 25 : 20,
          duration: withExtra ? 40 : 30,
          availableExtras: extras,
        },
      });
    }
    return route.fulfill({
      json: {
        price: withExtra ? 30 : 25,
        priceMax: withExtra ? 37 : 32,
        duration: withExtra ? 55 : 45,
        variantName: 'Pelo corto',
        appliedTariff: { name: 'Pelo corto', price: 25, priceMax: 32, duration: 45 },
        availableExtras: extras,
      },
    });
  });
  await page.route('**/api/auth/client/appointments/availability?*', (route) => {
    const day = new URL(route.request().url()).searchParams.get('date');
    return route.fulfill(
      booked ? { status: 409 } : { json: day === '2027-01-12' ? [startsAt] : [] },
    );
  });
  await page.route('**/api/auth/client/appointments', (route) => {
    if (route.request().method() === 'POST') {
      expect(route.request().headers().authorization).toBe('Bearer client-test');
      expect(route.request().postDataJSON()).toEqual({
        petId: 'pet',
        serviceId: 'bath',
        startsAt,
        extraIds: ['brush'],
        hasKnots: false,
        expectedPrice: 30,
        expectedDuration: 55,
        expectedPriceMax: 37,
      });
      booked = true;
      return route.fulfill({ status: 201 });
    }
    return route.fulfill({
      json: booked
        ? [
            {
              id: 'appointment',
              startsAt,
              duration: 45,
              price: 25,
              serviceName: 'Baño',
              petName: 'Milo',
              status: 'CONFIRMED',
              canCancel: true,
              cancellationHours: 8,
            },
          ]
        : [],
    });
  });
  await page.goto('/reservar?servicio=bath');
  await expect(
    page.getByText(/Por seguridad, solo puedes tener una cita futura confirmada/),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mis citas' })).toHaveCount(0);
  const progress = page.getByRole('list', { name: 'Pasos de la reserva' });
  const summary = page.getByRole('region', { name: 'Resumen', exact: true });
  const next = page.getByRole('button', { name: 'Continuar' });
  await expect(progress.locator('[aria-current="step"]')).toContainText('Mascota');
  await expect(summary).toHaveCount(0);
  await expect(next).toBeDisabled();
  await page.getByRole('radio', { name: /Milo/ }).check();
  await next.click();
  await expect(progress.locator('[aria-current="step"]')).toContainText('Servicio');
  await expect(page.getByRole('radio', { name: 'Baño' })).toBeChecked();
  const servicePages = page.getByRole('navigation', { name: 'Páginas de servicios' });
  await expect(servicePages.getByText('Página 2 de 2 · 6 servicios')).toBeVisible();
  await servicePages.getByRole('button', { name: 'Anterior' }).click();
  await expect(page.getByRole('radio')).toHaveCount(4);
  await expect(page.getByRole('radio', { name: 'Baño' })).toHaveCount(0);
  await page.getByRole('radio', { name: 'Servicio 1', exact: true }).check();
  await expect(page.getByRole('link', { name: 'Llamar a la peluquería' })).toHaveAttribute(
    'href',
    'tel:+34600123456',
  );
  await expect(next).toBeDisabled();
  await page.getByRole('radio', { name: 'Servicio 2', exact: true }).check();
  await expect(page.getByRole('link', { name: /Nazaret/i })).toHaveCount(0);
  await next.click();
  await expect(page.getByText('Precio base del servicio')).toBeVisible();
  await page.getByRole('checkbox', { name: /Cepillado/ }).check();
  await expect(
    page.getByRole('region', { name: 'Tarifa y extras' }).getByRole('status'),
  ).toContainText('40 min');
  await page.getByRole('button', { name: 'Atrás', exact: true }).click();
  await servicePages.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('radio', { name: 'Baño' }).check();
  const tariff = page.getByText('Tarifa aplicada', { exact: true });
  await expect(tariff).toHaveCount(0);
  await expect(summary).toHaveCount(0);
  await next.click();
  await expect(progress.locator('[aria-current="step"]')).toContainText('Tarifa y extras');
  await expect(servicePages).toHaveCount(0);
  await expect(summary).toHaveCount(0);
  await expect(tariff).toBeVisible();
  const tariffBox = (await tariff.boundingBox())!;
  const extrasBox = (await page.getByRole('group', { name: 'Extras opcionales' }).boundingBox())!;
  if (page.viewportSize()!.width >= 760) {
    expect(extrasBox.x).toBeGreaterThan(tariffBox.x + tariffBox.width);
  } else {
    expect(extrasBox.y).toBeGreaterThan(tariffBox.y + tariffBox.height);
  }
  await next.click();
  await expect(progress.locator('[aria-current="step"]')).toContainText('Fecha y hora');
  await expect(page.getByRole('button', { name: /lunes, 11 de enero.*sin huecos/ })).toBeDisabled();
  await expect(summary).toHaveCount(0);
  await page.getByRole('button', { name: /martes, 12 de enero/ }).click();
  await expect(page.getByRole('radio')).toHaveCount(1);
  await expect(summary).toHaveCount(0);
  await expect(next).toBeDisabled();
  await page.getByRole('radio', { name: '10:00' }).check();
  await expect(summary).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Confirmar cita' })).toHaveCount(0);
  await next.click();
  await expect(progress.locator('[aria-current="step"]')).toContainText('Resumen');
  await expect(page.getByRole('heading', { name: 'Resumen', exact: true })).toBeFocused();
  await expect(summary.getByText('Milo', { exact: true })).toBeVisible();
  await expect(summary.getByText('Baño', { exact: true })).toBeVisible();
  await expect(summary.getByText(/martes, 12 de enero.*10:00/)).toBeVisible();
  await page.getByRole('button', { name: 'Atrás', exact: true }).click();
  await expect(page.getByRole('radio', { name: '10:00' })).toBeChecked();
  await next.click();
  await summary.getByRole('button', { name: 'Cambiar servicio' }).click();
  await expect(page.getByRole('radio', { name: 'Baño' })).toBeChecked();
  await next.click();
  await next.click();
  await expect(page.getByRole('radio', { name: '10:00' })).toBeChecked();
  await next.click();
  await summary.getByRole('button', { name: 'Revisar tarifa y extras' }).click();
  const extra = page.getByRole('checkbox', { name: /Cepillado/ });
  const pricing = page.getByRole('region', { name: 'Tarifa y extras' }).getByRole('status');
  await extra.check();
  await expect(pricing).toContainText(/30.*37/);
  await expect(pricing).toContainText('55 min');
  await expect(page.getByText('Añadido', { exact: true })).toBeVisible();
  await extra.uncheck();
  await expect(pricing).toContainText(/25.*32/);
  await expect(pricing).toContainText('45 min');
  await extra.check();
  await next.click();
  await expect(summary).toHaveCount(0);
  await expect(page.getByRole('radio', { name: '10:00' })).not.toBeChecked();
  await expect(next).toBeDisabled();
  await page.getByRole('radio', { name: '10:00' }).check();
  await next.click();
  await expect(summary.getByText('Cepillado')).toBeVisible();
  await expect(summary.getByText(/30.*37.*55 min/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  await page.getByRole('button', { name: 'Confirmar cita' }).click();
  await expect(page.getByText('Cita confirmada.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mis citas' })).toBeVisible();
  await expect(page.getByLabel('Mascota', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Aún no hay citas en tu historial.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Milo · Baño' })).toBeVisible();
  const bookingNav = page.getByRole('navigation', { name: 'Reservas' });
  await bookingNav.getByRole('link', { name: 'Solicitar cita' }).click();
  await expect(
    page.getByText('Ya tienes una cita futura. Puedes consultarla en la sección Mis citas.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirmar cita' })).toHaveCount(0);
  await bookingNav.getByRole('link', { name: 'Mis citas' }).click();
  await expect(page.getByRole('heading', { name: 'Milo · Baño' })).toBeVisible();
});

test('mantiene el perfil visible y bloquea sus funciones hasta verificar el correo', async ({
  page,
}) => {
  let emailVerified = false;
  let preference = { phone: '34600123456', optedIn: false };
  await page.route('**/api/auth/client/whatsapp-reminders', (route) => {
    expect(emailVerified).toBe(true);
    if (route.request().method() === 'PUT') {
      expect(route.request().postDataJSON()).toEqual({ optedIn: !preference.optedIn });
      preference = { ...preference, optedIn: !preference.optedIn };
    }
    return route.fulfill({ json: preference });
  });
  await page.route('**/api/auth/client/pets', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/auth/register', (route) => {
    expect(route.request().postDataJSON()).toEqual({
      name: 'Clara Prueba',
      email: 'clara@example.com',
      phone: '600 123 456',
      dni: '12345678Z',
      password: 'client-test-password',
      pet: {
        name: 'Milo',
        species: 'Perro',
        weight: 6,
        birthDate: '2022-01-01',
        approximateBirth: false,
        breed: 'Mestizo',
        coat: 'No lo sé',
        notes: '',
      },
    });
    return route.fulfill({ json: { token: 'client-test' } });
  });
  await page.route('**/api/auth/client/login', (route) =>
    route.fulfill({ json: { token: 'client-test' } }),
  );
  await page.route('**/api/auth/client/access', (route) =>
    route.fulfill({ json: { requiresInitialPassword: false } }),
  );
  await page.route('**/api/auth/client/me', (route) => {
    expect(route.request().headers().authorization).toBe('Bearer client-test');
    return route.fulfill({
      json: { name: 'Clara Prueba', email: 'clara@example.com', emailVerified },
    });
  });
  await page.goto('/registro');
  const accountMenu = page.getByRole('button', { name: 'Menú de mi cuenta' });
  await expect(accountMenu).toHaveCount(0);
  await page.getByLabel('Tu nombre').fill('Clara Prueba');
  await page.getByLabel('Correo electrónico').fill('clara@example.com');
  await page.getByLabel('Contraseña').fill('client-test-password');
  await expect(page.getByLabel('Teléfono de contacto')).toHaveAttribute('required', '');
  await page.getByLabel('Teléfono de contacto').fill('600 123 456');
  const dni = page.getByLabel('DNI o NIE');
  await expect(dni).toHaveAttribute('required', '');
  await dni.fill('A');
  expect(await dni.evaluate((input: HTMLInputElement) => input.validity.patternMismatch)).toBe(
    true,
  );
  await dni.fill('12345678A');
  expect(await dni.evaluate((input: HTMLInputElement) => input.validity.customError)).toBe(true);
  await dni.fill('12345678Z');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Paso 2 de 2 · Tu primera mascota' }),
  ).toBeVisible();
  await page.getByLabel('¿Cómo se llama?').fill('Milo');
  await page.getByLabel('Peso aproximado (kg)').fill('6');
  await expect(page.getByLabel('Fecha de nacimiento')).toHaveAttribute('required', '');
  await page.getByLabel('Fecha de nacimiento').fill('2022-01-01');
  await page.getByLabel('Raza', { exact: true }).fill('Mestizo');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/verificar-correo\/pendiente$/);
  await page.getByRole('link', { name: 'Ir a Mi espacio' }).click();
  await expect(page.getByRole('heading', { name: 'Hola, Clara Prueba' })).toBeVisible();
  await expect(page.locator('.client-profile-welcome').getByText('Mi perfil')).toBeVisible();
  await expect(page.getByText('Correo electrónico: clara@example.com')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mis mascotas' })).toHaveCount(0);
  await expect(page.locator('.client-profile-welcome').getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Avisos por WhatsApp' })).toHaveCount(0);
  await expect(page.getByText('Verificación de correo pendiente.')).toBeVisible();
  await expect(
    page.getByText('Verifica tu correo para acceder a las funciones de tu cuenta.'),
  ).toBeVisible();
  await page.goto('/reservar?seccion=citas');
  await expect(page).toHaveURL(/\/verificar-correo\/pendiente$/);
  await page.goto('/mi-espacio#recordatorios');
  await expect(page.locator('#recordatorios')).toHaveCount(0);
  await accountMenu.click();
  const accountLinks = page.getByRole('navigation', { name: 'Mi cuenta', exact: true });
  await expect(accountLinks.getByRole('link', { name: 'Mi perfil' })).toHaveAttribute(
    'href',
    '/mi-espacio',
  );
  await expect(accountLinks.getByRole('link')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(accountMenu).toBeFocused();
  await expect(accountLinks).toBeHidden();
  await accountMenu.click();
  await accountLinks.getByRole('link', { name: 'Mi perfil' }).click();
  await expect(page).toHaveURL(/\/mi-espacio$/);
  await expect(accountLinks).toBeHidden();
  await accountMenu.click();
  await page
    .locator('#public-account-panel')
    .getByRole('button', { name: 'Cerrar sesión' })
    .click();
  await expect(page).toHaveURL(/\/iniciar-sesion$/);
  await expect(accountMenu).toHaveCount(0);
  await page.getByLabel('Correo electrónico').fill('clara@example.com');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Contraseña').fill('client-test-password');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Hola, Clara Prueba' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Avisos por WhatsApp' })).toHaveCount(0);
  emailVerified = true;
  await expect(page.getByRole('heading', { name: 'Avisos por WhatsApp' })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Avisos por WhatsApp' }).getByRole('textbox'),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Aceptar y activar avisos' }).click();
  await expect(page.getByText('Preferencias guardadas.')).toBeVisible();
  await expect(page.getByText('Avisos activados')).toBeVisible();
  await page.getByRole('button', { name: 'Desactivar avisos' }).click();
  await expect(page.getByText('Avisos desactivados')).toBeVisible();
});
