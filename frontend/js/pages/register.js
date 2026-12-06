import { api, currentCustomer } from '../api.js';
import '../layout.js';
import { $, formData, showFormError, withBusy } from '../ui.js';
import { completeLogin, safeNext } from '../auth-helpers.js';

if (currentCustomer()) location.replace(safeNext());
$('#login-link').search = location.search;

$('#register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const data = formData(form);

  // Quick checks in the browser for a fast answer. The SERVER checks again:
  // browser checks can be bypassed, so they are only for convenience.
  if (!data.fullName.trim()) return showFormError(form, 'Please enter your full name.');
  if (data.password.length < 8 || !/[A-Za-z]/.test(data.password) || !/\d/.test(data.password)) {
    return showFormError(form, 'Password must be at least 8 characters, with a letter and a number.');
  }

  await withBusy(e.submitter, async () => {
    try {
      await completeLogin(await api('/api/auth/register', { method: 'POST', body: data }));
    } catch (err) {
      showFormError(form, err.message);
    }
  });
});
