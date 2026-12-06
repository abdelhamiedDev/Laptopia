import { api } from '../api.js';
import '../layout.js';
import { $, escapeHtml, formData, showFormError, withBusy, params } from '../ui.js';

const token = params().get('token');
const form = $('#reset-form');
if (!token) showFormError(form, 'This link is incomplete. Please request a new reset link.');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const { password, confirm } = formData(form);
  if (password !== confirm) return showFormError(form, 'The two passwords do not match.');

  await withBusy(e.submitter, async () => {
    try {
      const result = await api('/api/auth/reset-password', { method: 'POST', body: { token, password } });
      form.outerHTML = `<p class="notice notice-success">${escapeHtml(result.message)}</p><a class="btn btn-block" href="/login.html">Log in</a>`;
    } catch (err) {
      showFormError(form, err.message);
    }
  });
});
