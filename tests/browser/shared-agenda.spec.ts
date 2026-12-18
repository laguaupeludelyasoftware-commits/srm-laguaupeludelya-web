import { test, expect } from '@playwright/test';

test('recuerda la gestión y abre un hueco libre sin invadir el descanso', async ({
  page,
  context,
}) => {
  await context.route('**/api/auth/login', (route) =>
    route.fulfill({ json: { token: 'temporary' } }),
  );
  await context.route('**/api/management/session', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ json: { token: 'device-test' } })
      : route.fulfill({ status: 204 }),
  );
  await context.route('**/api/public/business', (route) =>
    route.fulfill({ json: { contact: null, services: [] } }),
  );
  let blocked = false;
  await context.route('**/api/management/appointments**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/blocks')) {
      expect(route.request().postDataJSON()).toEqual({
        start: expect.stringMatching(/T12:30$/),
        end: expect.stringMatching(/T13:00$/),
      });
      blocked = true;
      return route.fulfill({ status: 201 });
    }
    if (url.pathname.endsWith('/blocks/partial')) {
      expect(route.request().method()).toBe('DELETE');
      blocked = false;
      return route.fulfill({ status: 204 });
    }
    if (url.pathname.endsWith('/plan')) {
      const date = url.searchParams.get('from')!;
      return route.fulfill({
        json: [
          {
            date,
            blocks: blocked
              ? [{ id: 'partial', start: date + 'T12:30:00', end: date + 'T13:00:00' }]
              : [],
            shifts: [
              { start: date + 'T09:00:00', end: date + 'T14:00:00' },
              { start: date + 'T16:00:00', end: date + 'T18:00:00' },
            ],
            starts: blocked ? [] : [date + 'T12:30:00'],
            minutesAvailable: { '12:30': 90 },
          },
        ],
      });
    }
    return route.fulfill({ json: url.pathname.endsWith('pending-approval') ? {} : [] });
  });
  await context.route('**/api/management/clients/page?*', (route) =>
    route.fulfill({ json: { items: [], hasNext: false } }),
  );
  await page.goto('/acceso-gestion');
  await page.getByLabel('Usuario').fill('nazaret');
  await page.getByLabel('Contraseña').fill('test-password');
  await page.getByLabel(/Recordar en este dispositivo/).check();
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/gestion$/);
  const next = await context.newPage();
  await next.goto('/gestion');
  const slot = next.getByRole('button', { name: /Añadir cita .*12:30/ });
  await expect(slot).toBeVisible();
  await expect(slot).toBeEmpty();
  await expect(next.locator('.active-shift')).toHaveCount(2);
  await expect(next.getByRole('button', { name: /Añadir cita .*15:00/ })).toHaveCount(0);
  await next.getByRole('button', { name: 'Bloquear franja' }).click();
  await next.getByLabel('Desde', { exact: true }).fill('12:30');
  await next.getByLabel('Hasta', { exact: true }).fill('13:00');
  await next.getByRole('button', { name: 'Guardar bloqueo' }).click();
  const block = next.getByRole('button', { name: /Bloqueado.*12:30/ });
  await expect(block).toBeVisible();
  await expect(slot).toHaveCount(0);
  next.once('dialog', (dialog) => dialog.accept());
  await block.click();
  await expect(slot).toBeVisible();
  await slot.click();
  await expect(next.getByRole('dialog')).toContainText('12:30');
  await next.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click();
  await slot.focus();
  await slot.press('Enter');
  await expect(next.getByRole('dialog')).toContainText('12:30');
  await expect(next.locator('#booking-date')).toHaveValue(/\d{4}-\d{2}-\d{2}/);
});

test('arrastra una cita, permite cancelar y mantiene el horario ante un conflicto', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2027-01-11T08:00:00+01:00'));
  await page.addInitScript(() => sessionStorage.setItem('guaupelu-owner-session', 'owner-test'));
  const date = '2027-01-11';
  const original = date + 'T11:00:00';
  const proposed = date + 'T12:30:00';
  let writes = 0;
  await page.route('**/api/management/session', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/public/business', (route) =>
    route.fulfill({ json: { services: [], contact: null } }),
  );
  await page.route('**/api/management/appointments**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/plan'))
      return route.fulfill({
        json: [
          {
            date,
            blocks: [],
            shifts: [{ start: date + 'T09:00:00', end: date + 'T14:00:00' }],
            starts: [proposed],
            minutesAvailable: { '12:30': 90 },
          },
        ],
      });
    if (path.endsWith('/availability')) return route.fulfill({ json: [proposed] });
    if (path.endsWith('/reschedule')) {
      writes++;
      expect(request.postDataJSON()).toEqual({
        expectedStart: original,
        startsAt: proposed,
        revision: 2,
        reason: 'Ajuste de turno',
      });
      return route.fulfill({ status: 409 });
    }
    return route.fulfill({
      json: path.endsWith('pending-approval')
        ? {}
        : [
            {
              id: 'visit',
              clientId: 'client',
              petId: 'pet',
              serviceId: 'bath',
              serviceName: 'Baño',
              clientName: 'Ana',
              petName: 'Lola',
              duration: 45,
              price: 25,
              status: 'CONFIRMED',
              startsAt: original,
              revision: 2,
              canRecordAttendance: false,
            },
          ],
    });
  });
  await page.goto('/gestion');
  const source = page.locator('.timed-appointment[draggable=true]');
  const target = page.getByRole('button', { name: /Añadir cita .*12:30/ });
  await expect(source).toBeVisible();
  await expect(target).toBeVisible();
  const transfer = await page.evaluateHandle(() => new DataTransfer());
  await source.dispatchEvent('dragstart', { dataTransfer: transfer });
  await target.dispatchEvent('drop', { dataTransfer: transfer });
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('11:00 a 2027-01-11 12:30');
  const confirm = dialog.getByRole('button', { name: 'Confirmar cambio' });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('button', { name: 'Volver al detalle' }).click();
  expect(writes).toBe(0);
  await dialog.getByRole('button', { name: 'Cambiar fecha u hora' }).click();
  await dialog.locator('#reschedule-time').click();
  await page.getByRole('option', { name: '12:30' }).click();
  await dialog.getByLabel('Motivo del cambio').fill('Ajuste de turno');
  await confirm.click();
  await expect(dialog).toContainText('No se pudo reprogramar');
  await expect(confirm).toBeDisabled();
  expect(writes).toBe(1);
  await expect(source).toHaveAttribute('aria-label', /11:00/);
});
