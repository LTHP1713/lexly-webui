/**
 * F5c golden path (plan F5c "Done when", UI spec F5c). Against a live backend on Phase 5c: a
 * professor uploads a PDF and a DOCX, replaces one and edits the other; a student of the college
 * views the PDF and downloads the DOCX; a student of another college can open neither; the
 * C_ADMIN filters by professor and deletes one. Ends with a phone pass and removes the notes.
 *
 * Colleges, users and the subject are set up through the API (F2 covers those screens), and a
 * second professor shares one note through the API so the professor filter has something to hide.
 * Desktop only: the flow is stateful.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { API, docx, login, loginAndSettle, pdf } from './api'
import { SUPERADMIN, expectNoAxeViolations, expectNoHorizontalScroll, logOut } from './support'

const STAMP = Date.now().toString(36).toLowerCase()
const COLLEGE_CODE = `F5C${STAMP}`.toUpperCase().slice(0, 20)
const OTHER_CODE = `F5X${STAMP}`.toUpperCase().slice(0, 20)
const PASSWORD = 'my-own-pass-123'
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

const HANDOUT = `Article 21 handout ${STAMP}`
const READING = `Reading list ${STAMP}`
const READING_EDITED = `Reading list, week 2 ${STAMP}`
const COLLEAGUE_NOTE = `Writs primer ${STAMP}`

/** Filled by the setup test; the tests run in order in one worker. */
const tokens: Record<string, string> = {}

test.describe.configure({ mode: 'serial' })
test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'stateful flow: desktop only')

async function call(request: APIRequestContext, token: string, method: string, path: string, data?: unknown) {
  const response = await request.fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${token}` }, data })
  expect(response.ok(), `${method} ${path}: ${response.status()} ${await response.text()}`).toBe(true)
  return response.status() === 204 ? null : response.json()
}

type Note = { id: string; title: string; file: { originalFilename: string } }

async function professorNotes(request: APIRequestContext): Promise<Note[]> {
  return ((await call(request, tokens.EMP1, 'GET', '/professor/notes?size=50')) as { content: Note[] }).content
}

async function setUpCollege(request: APIRequestContext, superToken: string, code: string, label: string) {
  const college = (await call(request, superToken, 'POST', '/superadmin/colleges', { code, name: `${label} ${STAMP}` })) as { id: string }
  const adminEmail = `f5c.${code.toLowerCase()}@example.com`
  await call(request, superToken, 'POST', `/superadmin/colleges/${college.id}/admins`, {
    fullName: `${label} Admin`,
    email: adminEmail,
    temporaryPassword: 'temporary-pass-1',
  })
  return loginAndSettle(request, { email: adminEmail, password: 'temporary-pass-1' }, PASSWORD)
}

async function addUser(request: APIRequestContext, admin: string, role: string, fullName: string, loginId: string, code: string) {
  return (await call(request, admin, 'POST', '/college/users', {
    role,
    fullName,
    email: `${loginId.toLowerCase()}.${code.toLowerCase()}@example.com`,
    loginId,
  })) as { id: string }
}

async function collegeSignIn(page: Page, code: string, loginId: string) {
  await page.goto('/login')
  await page.getByRole('tab', { name: 'College' }).click()
  await page.getByLabel('College code').fill(code)
  await page.getByLabel('Roll no. or employee ID').fill(loginId)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign In' }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))
}

const noteCard = (page: Page, title: string) => page.getByRole('article', { name: title, exact: true })

test('setup: two colleges, professors, students and a shared subject (API)', async ({ request }) => {
  const superToken =
    (await login(request, { email: SUPERADMIN.email, password: SUPERADMIN.newPassword })) ??
    (await loginAndSettle(request, { email: SUPERADMIN.email, password: SUPERADMIN.password }, SUPERADMIN.newPassword))

  tokens.admin = await setUpCollege(request, superToken, COLLEGE_CODE, 'F5c College')
  const menon = await addUser(request, tokens.admin, 'C_PROFESSOR', 'Dr. Kavya Menon', 'EMP1', COLLEGE_CODE)
  const iyer = await addUser(request, tokens.admin, 'C_PROFESSOR', 'Dr. Arjun Iyer', 'EMP2', COLLEGE_CODE)
  await addUser(request, tokens.admin, 'C_STUDENT', 'Asha Rao', 'R001', COLLEGE_CODE)
  const subject = (await call(request, tokens.admin, 'POST', '/college/subjects', {
    code: 'CON-101',
    name: 'Constitutional Law I',
    description: null,
  })) as { id: string }
  await call(request, tokens.admin, 'PUT', `/college/subjects/${subject.id}/professors`, { professorIds: [menon.id, iyer.id] })
  for (const loginId of ['EMP1', 'EMP2', 'R001']) {
    tokens[loginId] = await loginAndSettle(request, { collegeCode: COLLEGE_CODE, loginId, password: loginId }, PASSWORD)
  }

  const otherAdmin = await setUpCollege(request, superToken, OTHER_CODE, 'F5c Other College')
  await addUser(request, otherAdmin, 'C_STUDENT', 'Neha Das', 'R001', OTHER_CODE)
  tokens.outsider = await loginAndSettle(request, { collegeCode: OTHER_CODE, loginId: 'R001', password: 'R001' }, PASSWORD)

  const shared = await request.post(`${API}/professor/notes`, {
    headers: { Authorization: `Bearer ${tokens.EMP2}` },
    multipart: {
      subjectId: subject.id,
      title: COLLEAGUE_NOTE,
      file: { name: 'writs.pdf', mimeType: 'application/pdf', buffer: pdf('Writs primer') },
    },
  })
  expect(shared.ok(), `colleague note: ${await shared.text()}`).toBe(true)
})

test('professor uploads a PDF and a DOCX, edits one and replaces the other', async ({ page, request }) => {
  await collegeSignIn(page, COLLEGE_CODE, 'EMP1')
  await page.goto('/professor/notes')
  await expect(page.getByRole('heading', { level: 1, name: 'Study notes' })).toBeVisible()
  await expect(noteCard(page, COLLEAGUE_NOTE)).toBeVisible()
  // Another professor's note can be opened but not changed.
  await expect(noteCard(page, COLLEAGUE_NOTE).getByRole('button', { name: 'Edit' })).toHaveCount(0)

  for (const [title, description, file] of [
    [HANDOUT, 'Right to life and personal liberty.', { name: 'article-21.pdf', mimeType: 'application/pdf', buffer: pdf('Article 21') }],
    [READING, '', { name: 'reading-list.docx', mimeType: DOCX_TYPE, buffer: docx('Maneka Gandhi v Union of India') }],
  ] as const) {
    await page.getByRole('button', { name: 'Upload note' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Upload a note' })
    await dialog.getByLabel(/^Subject/).selectOption({ label: 'CON-101 · Constitutional Law I' })
    await dialog.getByLabel(/^Title/).fill(title)
    if (description) await dialog.getByLabel(/^Description/).fill(description)
    await dialog.locator('input[type="file"]').setInputFiles(file)
    await expect(dialog.getByText(file.name)).toBeVisible()
    if (title === HANDOUT) await expectNoAxeViolations(page)
    await dialog.getByRole('button', { name: 'Upload', exact: true }).click()
    await expect(page.getByText(`'${title}' shared with students.`)).toBeVisible()
    await expect(noteCard(page, title)).toBeVisible()
  }
  await expect(noteCard(page, HANDOUT).getByText('PDF', { exact: true })).toBeVisible()
  await expect(noteCard(page, READING).getByText('Word', { exact: true })).toBeVisible()

  // Edit the DOCX's title and description.
  await noteCard(page, READING).getByRole('button', { name: 'Edit' }).click()
  const edit = page.getByRole('dialog', { name: 'Edit note' })
  await edit.getByLabel(/^Title/).fill(READING_EDITED)
  await edit.getByLabel(/^Description/).fill('Read before the second lecture.')
  await edit.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Note updated.')).toBeVisible()
  await expect(noteCard(page, READING_EDITED).getByText('Read before the second lecture.')).toBeVisible()

  // Replace the PDF's file.
  await noteCard(page, HANDOUT).getByRole('button', { name: 'Replace file' }).click()
  const replace = page.getByRole('dialog', { name: `Replace the file of '${HANDOUT}'` })
  await replace.locator('input[type="file"]').setInputFiles({
    name: 'article-21-v2.pdf',
    mimeType: 'application/pdf',
    buffer: pdf('Article 21, revised'),
  })
  await replace.getByRole('button', { name: 'Replace file' }).click()
  await expect(page.getByText('File replaced.')).toBeVisible()
  await expectNoAxeViolations(page)

  const notes = await professorNotes(request)
  expect(notes.find((n) => n.title === HANDOUT)?.file.originalFilename).toBe('article-21-v2.pdf')
  expect(notes.find((n) => n.title === READING_EDITED)?.file.originalFilename).toBe('reading-list.docx')
  await logOut(page)
})

test('a student of the college views the PDF and downloads the DOCX', async ({ page }) => {
  await collegeSignIn(page, COLLEGE_CODE, 'R001')
  await page.goto('/student/notes')
  await expect(page.getByRole('heading', { level: 1, name: 'Study notes' })).toBeVisible()
  await expect(page.getByText('3 notes')).toBeVisible()

  await page.getByLabel('Search notes').fill('week 2')
  await expect(page).toHaveURL(/[?&]q=week\+2/)
  await expect(page.getByText('1 note', { exact: true })).toBeVisible()
  await expect(noteCard(page, READING_EDITED)).toBeVisible()
  await expectNoAxeViolations(page)

  const downloading = page.waitForEvent('download')
  await noteCard(page, READING_EDITED).getByRole('button', { name: 'Download' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('reading-list.docx')

  await page.getByRole('button', { name: 'Clear filters' }).click()
  await noteCard(page, HANDOUT).getByRole('button', { name: 'View' }).click()
  await expect(page.getByTitle(`PDF: ${HANDOUT}`)).toBeVisible()
  await expectNoAxeViolations(page)
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByTitle(`PDF: ${HANDOUT}`)).toHaveCount(0)
  await logOut(page)
})

test("a student of another college can't see or open either note", async ({ page, request }) => {
  const notes = await professorNotes(request)
  expect(notes).toHaveLength(3)
  for (const note of notes) {
    const response = await request.get(`${API}/student/notes/${note.id}/file`, { headers: { Authorization: `Bearer ${tokens.outsider}` } })
    expect(response.status(), note.title).toBe(404)
    expect(((await response.json()) as { error: string }).error).toBe('NOT_FOUND')
  }
  await collegeSignIn(page, OTHER_CODE, 'R001')
  await page.goto('/student/notes')
  await expect(page.getByText('Your professors haven’t shared any notes yet.')).toBeVisible()
  await logOut(page)
})

test('the C_ADMIN filters by professor and deletes a note', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('tab', { name: 'Email' }).click()
  await page.getByRole('textbox', { name: 'Email' }).fill(`f5c.${COLLEGE_CODE.toLowerCase()}@example.com`)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign In' }).click()
  await expect(page).toHaveURL(/\/college$/)

  await page.goto('/college/notes')
  const table = page.getByRole('table', { name: 'Study notes' })
  await expect(table.getByRole('row')).toHaveCount(4)
  // Metadata only: the C_ADMIN can't open files.
  await expect(page.getByRole('button', { name: /^(View|Download)$/ })).toHaveCount(0)

  await page.getByLabel('Professor').selectOption({ label: 'Dr. Kavya Menon' })
  await expect(page).toHaveURL(/[?&]professorId=/)
  await expect(page.getByText('2 notes')).toBeVisible()
  await expect(table.getByText(COLLEAGUE_NOTE)).toHaveCount(0)
  await expectNoAxeViolations(page)

  await table.getByRole('button', { name: `Delete ${READING_EDITED}` }).click()
  const confirm = page.getByRole('dialog', { name: `Delete '${READING_EDITED}'?` })
  await confirm.getByRole('button', { name: 'Delete note' }).click()
  await expect(page.getByText('Note deleted.')).toBeVisible()
  await expect(page.getByText('1 note', { exact: true })).toBeVisible()
  await expect(table.getByText(READING_EDITED)).toHaveCount(0)
  await logOut(page)
})

test('the student notes work on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await collegeSignIn(page, COLLEGE_CODE, 'R001')
  await page.goto('/student/notes')
  await expect(page.getByText('2 notes')).toBeVisible()
  await expect(noteCard(page, READING_EDITED)).toHaveCount(0)
  await expectNoHorizontalScroll(page)
  await expectNoAxeViolations(page)
  await logOut(page)
})

/**
 * Removes the notes this run created. An afterAll hook rather than a test, so a failure earlier in the
 * serial flow (which skips the remaining tests) still doesn't leave notes and their files on the backend.
 */
test.afterAll(async ({ request }) => {
  if (!tokens.admin || !tokens.EMP1) return
  const listed = await request.get(`${API}/professor/notes?size=50`, { headers: { Authorization: `Bearer ${tokens.EMP1}` } })
  if (!listed.ok()) return
  for (const note of ((await listed.json()) as { content: Note[] }).content) {
    await request.delete(`${API}/college/notes/${note.id}`, { headers: { Authorization: `Bearer ${tokens.admin}` } }).catch(() => undefined)
  }
})
