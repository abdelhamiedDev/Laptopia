import { api, currentCustomer } from '../api.js';
import '../layout.js';
import { $, formData, showFormError, withBusy } from '../ui.js';
import { completeLogin, safeNext } from '../auth-helpers.js';

if (currentCustomer()) location.replace(safeNext());

// keep "?next=" when switching to the register page
$('#register-link').search = location.search;

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const { email, password } = formData(form);
  if (!email || !password) return showFormError(form, 'Please enter your email and password.');

  await withBusy(e.submitter, async () => {
    try {
      await completeLogin(await api('/api/auth/login', { method: 'POST', body: { email, password } }));
    } catch (err) {
      showFormError(form, err.message);
    }
  });
});
