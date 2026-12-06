import { api } from '../api.js';
import '../layout.js';
import { $, escapeHtml, formData, showFormError, withBusy } from '../ui.js';

$('#forgot-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  await withBusy(e.submitter, async () => {
    try {
      const result = await api('/api/auth/forgot-password', { method: 'POST', body: formData(form) });
      showFormError(form, null);
      // In development there is no real email, so the server also returns the link.
      $('#forgot-result').innerHTML = `
        <p class="notice notice-success" style="margin-top:16px">${escapeHtml(result.message)}</p>
        ${result.devResetLink ? `<p class="notice notice-info small">Development mode (no real email is sent):
          <a href="${escapeHtml(new URL(result.devResetLink).pathname + new URL(result.devResetLink).search)}">open the reset link</a>.
          It is also written to backend/logs/outbox.log.</p>` : ''}`;
    } catch (err) {
      showFormError(form, err.message);
    }
  });
});
