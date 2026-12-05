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
  await expect(history.getByText('Realizada')).toBeVisible();
  await upcoming.getByRole('button', { name: 'Cancelar cita' }).click();
  await upcoming.getByRole('button', { name: 'Conservar cita' }).click();
  expect(cancelled).toBe(false);
  await upcoming.getByRole('button', { name: 'Cancelar cita' }).click();
  await upcoming.getByRole('button', { name: 'Confirmar cancelación' }).click();
  await expect(upcoming.getByText('No tienes próximas citas.')).toBeVisible();
  await expect(history.getByText('Cancelada en plazo')).toBeVisible();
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
  let pets = [dog, cat];
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-client-session', 'client-test'));
  await page.route('**/api/auth/client/me', (route) =>
    route.fulfill({ json: { name: 'Clara', email: 'clara@example.test', emailVerified: true } }),
  );
  await page.route('**/api/auth/client/pets', (route) => route.fulfill({ json: pets }));
  await page.route('**/api/auth/client/pets/nube', (route) => {
    expect(route.request().method()).toBe('DELETE');
    pets = [dog];
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/auth/client/whatsapp-reminders', (route) =>
    route.fulfill({ json: { phone: '', optedIn: false } }),
  );
  await page.goto('/mi-espacio');
  await expect(page.getByRole('link', { name: 'Solicitar cita' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar a Milo' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Eliminar a Milo' })).toBeDisabled();
  await page.getByRole('button', { name: 'Editar a Nube' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Eliminar a Nube' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Eliminar mascota' }).click();
  await expect(page.getByText('Mascota eliminada.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nube' })).toHaveCount(0);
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
  await expect(page.getByRole('heading', { name: 'Lúa' })).toBeVisible();
});

test('añade la primera mascota y reserva un hueco libre con el correo verificado', async ({
  page,
}) => {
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
  let hasPet = false;
  await page.route('**/api/auth/client/pets', (route) => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toMatchObject({
        name: 'Milo',
        species: 'Perro',
        weight: 6,
      });
      hasPet = true;
      return route.fulfill({ status: 201, json: pet });
    }
    return route.fulfill({ json: hasPet ? [pet] : [] });
  });
  await page.route('**/api/public/business', (route) =>
    route.fulfill({
      json: {
        contact: null,
        services: [{ id: 'bath', name: 'Baño', species: ['Perro'], price: 25, duration: 45 }],
      },
    }),
  );
  const startsAt = '2027-01-12T10:00:00';
  let booked = false;
  await page.route('**/api/auth/client/appointments/quote?*', (route) =>
    route.fulfill({ json: { price: 25, duration: 45, availableExtras: [] } }),
  );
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
        extraIds: [],
        hasKnots: false,
        expectedPrice: 25,
        expectedDuration: 45,
        expectedPriceMax: 25,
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
  await expect(page.getByRole('heading', { name: 'Añade tu primera mascota' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirmar cita' })).toHaveCount(0);
  await page.getByLabel('¿Cómo se llama?').fill('Milo');
  await page.getByLabel('Peso aproximado (kg)').fill('6');
  const breed = page.getByLabel('Raza', { exact: true });
  await expect(breed).toHaveAttribute('required', '');
  await page.getByRole('button', { name: 'Guardar mascota y continuar' }).click();
  await expect(breed).toBeFocused();
  await breed.fill('Mestizo');
  await page.getByRole('button', { name: 'Guardar mascota y continuar' }).click();
  await expect(page.getByText('Paso 2 de 2')).toBeVisible();
  await expect(page.getByLabel('Servicio')).toHaveValue('bath');
  await expect(page.getByLabel('Mascota')).toHaveValue('pet');
  await expect(page.getByRole('button', { name: /lunes, 11 de enero.*sin huecos/ })).toBeDisabled();
  await page.getByRole('button', { name: /martes, 12 de enero/ }).click();
  await expect(page.getByRole('radio')).toHaveCount(1);
  await page.getByRole('radio', { name: '10:00' }).check();
  await page.getByRole('button', { name: 'Confirmar cita' }).click();
  await expect(page.getByText('Cita confirmada.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mis citas' })).toBeVisible();
  await expect(page.getByLabel('Mascota', { exact: true })).toHaveCount(0);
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

test('registra, cierra sesión y vuelve a entrar sin verificar el correo', async ({ page }) => {
  let preference = { phone: '', optedIn: false };
  await page.route('**/api/auth/client/whatsapp-reminders', (route) => {
    if (route.request().method() === 'PUT') {
      expect(route.request().postDataJSON()).toEqual({ phone: '600 123 456', optedIn: true });
      preference = { phone: '34600123456', optedIn: true };
    }
    return route.fulfill({ json: preference });
  });
  await page.route('**/api/auth/client/pets', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/auth/register', (route) => {
    expect(route.request().postDataJSON()).toEqual({
      name: 'Clara Prueba',
      email: 'clara@example.com',
      password: 'client-test-password',
      pet: {
        name: 'Milo',
        species: 'Perro',
        weight: 6,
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
      json: { name: 'Clara Prueba', email: 'clara@example.com', emailVerified: false },
    });
  });
  await page.goto('/registro');
  const accountMenu = page.getByRole('button', { name: 'Menú de mi cuenta' });
  await expect(accountMenu).toHaveCount(0);
  await page.getByLabel('Tu nombre').fill('Clara Prueba');
  await page.getByLabel('Correo electrónico').fill('clara@example.com');
  await page.getByLabel('Contraseña').fill('client-test-password');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Paso 2 de 2 · Tu primera mascota' }),
  ).toBeVisible();
  await page.getByLabel('¿Cómo se llama?').fill('Milo');
  await page.getByLabel('Peso aproximado (kg)').fill('6');
  await page.getByLabel('Raza', { exact: true }).fill('Mestizo');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/verificar-correo\/pendiente$/);
  await page.getByRole('link', { name: 'Ir a Mi espacio' }).click();
  await expect(page.getByRole('heading', { name: 'Hola, Clara Prueba' })).toBeVisible();
  await expect(page.locator('.client-profile-welcome').getByText('Mi perfil')).toBeVisible();
  await expect(page.getByText('Correo electrónico: clara@example.com')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mis mascotas' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Mis citas', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Avisos por WhatsApp' })).toBeVisible();
  await expect(page.getByText('Verificación de correo pendiente.')).toBeVisible();
  await accountMenu.click();
  const accountLinks = page.getByRole('navigation', { name: 'Mi cuenta', exact: true });
  await expect(accountLinks.getByRole('link', { name: 'Mi perfil' })).toHaveAttribute(
    'href',
    '/mi-espacio',
  );
  await expect(accountLinks.getByRole('link', { name: 'Mis citas' })).toHaveAttribute(
    'href',
    '/reservar?seccion=citas',
  );
  await expect(accountLinks.getByRole('link')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(accountMenu).toBeFocused();
  await expect(accountLinks).toBeHidden();
  await accountMenu.click();
  await accountLinks.getByRole('link', { name: 'Mi perfil' }).click();
  await expect(page).toHaveURL(/\/mi-espacio$/);
  await expect(accountLinks).toBeHidden();
  await page.getByLabel('Teléfono para recordatorios').fill('600 123 456');
  await page.getByLabel(/acepto recibir recordatorios/).check();
  await page.getByRole('button', { name: 'Guardar preferencias' }).click();
  await expect(page.getByText('Preferencias guardadas.')).toBeVisible();
  await expect(page.getByText('Avisos activados')).toBeVisible();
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
  await expect(page.getByLabel(/acepto recibir recordatorios/)).toBeChecked();
});
