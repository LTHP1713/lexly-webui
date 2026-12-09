/**
 * F5d golden path (delivery plan Step 3, UI spec F5d). Against a live backend on `main` with
 * library notes free (backend PR #14): the SUPERADMIN uploads a PDF under a new category and edits
 * it; a DOCX goes up through the API; an S_STUDENT finds both by the category chip, views the PDF
 * and downloads the DOCX; with the trial ended in the database the student still opens them while
 * Vocab answers `402`; a C_STUDENT is sent to their home and refused by the API. Ends by deleting
 * the notes (one through the UI).
 *
 * Ending the trial writes to the **local** Postgres through `docker exec` (`E2E_DB_CONTAINER`,
 * default `lexly-postgres-1`). Never point this at a hosted database. Desktop only: stateful.
 */
import { execFileSync } from 'node:child_process'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { API, docx, login, loginAndSettle, pdf } from './api'
import { SUPERADMIN, expectNoAxeViolations, expectNoHorizontalScroll, logOut, signInWithEmail, superadminSignIn } from './support'

const STAMP = Date.now().toString(36).toLowerCase()
const CATEGORY = `Torts ${STAMP}`
const PDF_TITLE = `Negligence primer ${STAMP}`
const DOCX_TITLE = `Nuisance reading list ${STAMP}`
const STUDENT_EMAIL = `f5d.student.${STAMP}@example.com`
const STUDENT_PASSWORD = 'student-pass-1'
const COLLEGE_CODE = `F5D${STAMP}`.toUpperCase().slice(0, 20)
const PASSWORD = 'my-own-pass-123'
const DB_CONTAINER = process.env.E2E_DB_CONTAINER ?? 'lexly-postgres-1'

test.describe.configure({ mode: 'serial' })
test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'stateful flow: desktop only')

async function call(request: APIRequestContext, token: string, method: string, path: string, data?: unknown) {
  const response = await request.fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${token}` }, data })
  expect(response.ok(), `${method} ${path}: ${response.status()} ${await response.text()}`).toBe(true)
  return response.status() === 204 ? null : response.json()
}

async function superToken(request: APIRequestContext) {
  return (
    (await login(request, { email: SUPERADMIN.email, password: SUPERADMIN.newPassword })) ??
    (await loginAndSettle(request, { email: SUPERADMIN.email, password: SUPERADMIN.password }, SUPERADMIN.newPassword))
  )
}

type Note = { id: string; title: string }

async function ourNotes(request: APIRequestContext): Promise<Note[]> {
  const token = await superToken(request)
  const page = (await call(request, token, 'GET', `/superadmin/library-notes?q=${encodeURIComponent(STAMP)}&size=50`)) as {
    content: Note[]
  }
  return page.content
}

test.beforeAll(async ({ request }) => {
  const token = await superToken(request)
  const probe = await request.get(`${API}/superadmin/library-notes`, { headers: { Authorization: `Bearer ${token}` } })
  test.skip(probe.status() === 404, 'The backend has no library notes; run lexly-backend on main')
})

test.afterAll(async ({ request }) => {
  const token = await superToken(request)
  for (const note of await ourNotes(request)) {
    await request.delete(`${API}/superadmin/library-notes/${note.id}`, { headers: { Authorization: `Bearer ${token}` } })
  }
})

test('setup: an S_STUDENT, a C_STUDENT and a DOCX note (API)', async ({ request }) => {
  const registered = await request.post(`${API}/auth/register`, {
    data: { fullName: 'F5d Student', email: STUDENT_EMAIL, password: STUDENT_PASSWORD },
  })
  expect(registered.ok(), await registered.text()).toBe(true)

  const token = await superToken(request)
  const college = (await call(request, token, 'POST', '/superadmin/colleges', { code: COLLEGE_CODE, name: `F5d College ${STAMP}` })) as {
    id: string
  }
  const adminEmail = `f5d.cadmin.${STAMP}@example.com`
  await call(request, token, 'POST', `/superadmin/colleges/${college.id}/admins`, {
    fullName: 'F5d Admin',
    email: adminEmail,
    temporaryPassword: 'temporary-pass-1',
  })
  const admin = await loginAndSettle(request, { email: adminEmail, password: 'temporary-pass-1' }, PASSWORD)
  await call(request, admin, 'POST', '/college/users', {
    role: 'C_STUDENT',
    fullName: 'F5d College Student',
    email: `stu1.${STAMP}@example.com`,
    loginId: 'STU1',
  })

  const upload = await request.post(`${API}/superadmin/library-notes`, {
    headers: { Authorization: `Bearer ${token}` },
    multipart: {
      category: CATEGORY,
      title: DOCX_TITLE,
      file: {
        name: 'nuisance-reading.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: docx('Nuisance reading list'),
      },
    },
  })
  expect(upload.status(), await upload.text()).toBe(201)
})

test('the SUPERADMIN uploads a PDF under a new category and edits it', async ({ page }) => {
  await superadminSignIn(page)
  await page.goto('/admin/acts')
  await page.getByRole('navigation', { name: 'Content' }).getByRole('link', { name: 'Library notes' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Library notes' })).toBeVisible()

  await page.getByRole('button', { name: 'Upload note' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Upload a note' })
  await dialog.getByLabel(/Category/).fill(CATEGORY)
  await dialog.getByLabel(/Title/).fill(PDF_TITLE)
  await dialog.locator('input[type="file"]').setInputFiles({ name: 'negligence.pdf', mimeType: 'application/pdf', buffer: pdf('Negligence') })
  await dialog.getByRole('button', { name: 'Upload' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(`'${PDF_TITLE}' added to the library.`)).toBeVisible()

  await page.getByLabel('Search library notes').fill(STAMP)
  const card = page.getByRole('article', { name: PDF_TITLE })
  await expect(card).toBeVisible()
  await expect(card.getByText(CATEGORY)).toBeVisible()
  await expectNoAxeViolations(page)

  await card.getByRole('button', { name: 'Edit' }).click()
  const edit = page.getByRole('dialog', { name: 'Edit note' })
  await edit.getByLabel(/Description/).fill('Duty, breach and damage')
  await edit.getByRole('button', { name: 'Save changes' }).click()
  await expect(edit).toBeHidden()
  await expect(card.getByText('Duty, breach and damage')).toBeVisible()
  await logOut(page)
})

async function studentOpensNotes(page: Page) {
  await page.getByRole('navigation', { name: 'Primary' }).last().getByRole('link', { name: 'Notes', includeHidden: true }).click()
  await expect(page).toHaveURL(/\/library-notes$/)
  await page.getByRole('group', { name: 'Categories' }).getByRole('button', { name: CATEGORY }).click()
  await expect(page).toHaveURL(/category=/)
  await expect(page.getByRole('article', { name: PDF_TITLE })).toBeVisible()
  await expect(page.getByRole('article', { name: DOCX_TITLE })).toBeVisible()
}

test('an S_STUDENT finds both by category, views the PDF and downloads the DOCX', async ({ page }) => {
  await signInWithEmail(page, STUDENT_EMAIL, STUDENT_PASSWORD)
  await expect(page).toHaveURL(/\/dashboard$/)
  await studentOpensNotes(page)
  await expect(page.getByText(/Added by/)).toHaveCount(0)
  await expectNoAxeViolations(page)

  await page.getByRole('article', { name: PDF_TITLE }).getByRole('button', { name: 'View' }).click()
  const viewer = page.getByRole('dialog', { name: PDF_TITLE })
  await expect(viewer.locator('iframe')).toBeVisible()
  await viewer.getByRole('button', { name: 'Close' }).click()

  const downloading = page.waitForEvent('download')
  await page.getByRole('article', { name: DOCX_TITLE }).getByRole('button', { name: 'Download' }).click()
  expect((await downloading).suggestedFilename()).toBe('nuisance-reading.docx')

  await page.setViewportSize({ width: 390, height: 844 })
  await expectNoHorizontalScroll(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  await logOut(page)
})

test('with the trial ended, library notes stay open while Vocab needs a plan', async ({ page, request }) => {
  try {
    execFileSync('docker', [
      'exec',
      DB_CONTAINER,
      'psql',
      '-U',
      'lexly',
      '-d',
      'lexly',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      `update users set trial_ends_at = now() - interval '1 day', paid_until = null where email = '${STUDENT_EMAIL}'`,
    ])
  } catch (error) {
    test.skip(true, `Couldn't end the trial in ${DB_CONTAINER} (local Postgres through docker): ${String(error)}`)
  }

  const token = await login(request, { email: STUDENT_EMAIL, password: STUDENT_PASSWORD })
  expect(token).not.toBeNull()
  const me = (await call(request, token!, 'GET', '/users/me')) as { access?: { status: string } }
  expect(me.access?.status).toBe('EXPIRED')
  const vocab = await request.get(`${API}/vocab`, { headers: { Authorization: `Bearer ${token}` } })
  expect(vocab.status()).toBe(402)
  const notes = await request.get(`${API}/library-notes?q=${encodeURIComponent(STAMP)}`, { headers: { Authorization: `Bearer ${token}` } })
  expect(notes.status()).toBe(200)

  await signInWithEmail(page, STUDENT_EMAIL, STUDENT_PASSWORD)
  await expect(page).toHaveURL(/\/dashboard$/)
  await studentOpensNotes(page)
  await logOut(page)
})

test('a C_STUDENT is sent home and refused by the API', async ({ page, request }) => {
  // Settle the forced first-login change through the API, then sign in with the new password.
  const token = await loginAndSettle(request, { collegeCode: COLLEGE_CODE, loginId: 'STU1', password: 'STU1' }, PASSWORD)
  const refused = await request.get(`${API}/library-notes`, { headers: { Authorization: `Bearer ${token}` } })
  expect(refused.status()).toBe(403)

  await page.goto('/login')
  await page.getByRole('tab', { name: 'College' }).click()
  await page.getByLabel('College code').fill(COLLEGE_CODE)
  await page.getByLabel('Roll no. or employee ID').fill('STU1')
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign In' }).click()
  await expect(page).toHaveURL(/\/student$/)
  await page.goto('/library-notes')
  await expect(page).toHaveURL(/\/student$/)
  await logOut(page)
})

test('the SUPERADMIN deletes a note', async ({ page }) => {
  await superadminSignIn(page)
  await page.goto(`/admin/library-notes?q=${encodeURIComponent(STAMP)}`)
  const card = page.getByRole('article', { name: PDF_TITLE })
  await card.getByRole('button', { name: 'Delete' }).click()
  const confirm = page.getByRole('dialog', { name: `Delete '${PDF_TITLE}'?` })
  await confirm.getByRole('button', { name: 'Delete note' }).click()
  await expect(page.getByText('Note deleted.')).toBeVisible()
  await expect(card).toHaveCount(0)
  await logOut(page)
})
