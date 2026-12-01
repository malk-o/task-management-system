# Milestone 3: shared pieces everyone uses

## 1. Add a page (one line)
Create your page in `frontend/src/pages/`, then add one line to `frontend/src/routes.jsx`. It gets its own address, a sidebar link, and a browser-tab title. Your page receives `{ userId, onChange }` and can use nested routes below its path. Unknown addresses show the 404 page automatically.

## 2. Shared UI pieces (`frontend/src/components/ui`)
```jsx
import { Button, FormField, EmptyState, LoadingState, ErrorState, useToast, useConfirm } from '../components/ui';
```
| Piece | Use it for |
|---|---|
| `useToast()` | `toast.success('Saved.')`, `toast.error(e.message)` after an action |
| `useConfirm()` | `if (!(await confirm({ title: 'Delete task?', message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true }))) return;` before anything destructive |
| `<FormField label error hint>` | every input: shows the validation message and tells screen readers. Child is a function: `{(field) => <input {...field} value=... onChange=... />}` |
| `<Button variant loading>` | variants `primary`, `secondary`, `danger`, `ghost`; `loading` shows a spinner and disables it |
| `<LoadingState />`, `<EmptyState title>`, `<ErrorState message onRetry>` | the three states every page needs: loading, nothing yet, failed |

Every page must handle all three states. See `pages/NotificationsPage.jsx` for a full example.

## 3. End-to-end tests (Playwright, folder `e2e/`)
```
cd e2e
npm install
npx playwright install chromium     (once)
npm test                            (starts its own backend and frontend on ports 8180 and 5180)
npm run test:ui                     (optional: step through tests in a window)
```
- Put tests in `e2e/tests/<yourFeature>.spec.js`. Copy `notifications.spec.js` as a starting point.
- Helpers: `helpers/api.js` (`registerUser`, `loginViaApi`, `assignTaskTo`, `apiAs`) prepare data fast through the API; `helpers/ui.js` has `signIn`, `sidebar`, `navLink`.
- Always create a new user with `registerUser` instead of changing the demo accounts, so tests never disturb each other.
- Test names start with the user story id, e.g. `US12_editATask_updatesTheList`.
- The `End-to-end tests` job in GitHub Actions runs them on every pull request.

## 4. Rules
Write the test first and commit it before the code. One branch per task, pull request, green CI. Keep user stories (US8 and up) and the traceability table in the doc up to date.
