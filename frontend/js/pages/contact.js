// FR-25: contact / support form.
import { api, currentCustomer } from '../api.js';
import '../layout.js';
import { $, escapeHtml, formData, showFormError, withBusy } from '../ui.js';

const form = $('#contact-form');
const customer = currentCustomer();
if (customer) {
  form.contactName.value = customer.fullName;
  form.contactEmail.value = customer.email;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = formData(form);
  if (!data.message.trim()) return showFormError(form, 'Please write your message.');
  await withBusy(e.submitter, async () => {
    try {
      const result = await api('/api/support', { method: 'POST', body: data });
      form.outerHTML = `<p class="notice notice-success">${escapeHtml(result.message)}</p><a class="btn" href="/products.html">Continue shopping</a>`;
    } catch (err) {
      showFormError(form, err.message);
    }
  });
});
