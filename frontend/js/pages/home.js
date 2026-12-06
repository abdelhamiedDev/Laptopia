import { api } from '../api.js';
import { layoutReady } from '../layout.js';
import { $, escapeHtml, icon, categoryIcon, productCard, spinner } from '../ui.js';

$('#hero-art').innerHTML = `<div style="color:#c7d2fe">${icon('laptop', 220)}</div>`;

$('#perks').innerHTML = [
  ['truck', 'Free standard delivery', 'On orders over 20,000 EGP'],
  ['shield', 'Genuine parts', 'Checked compatibility, real warranty'],
  ['support', 'Real help', 'Ask us which part fits your model'],
].map(([i, title, text]) => `
  <div class="perk"><span style="color:var(--brand)">${icon(i, 28)}</span>
    <div><strong>${title}</strong><span class="muted small">${text}</span></div></div>`).join('');

$('#laptops').innerHTML = spinner();
$('#parts').innerHTML = spinner();
$('#accessories').innerHTML = spinner();

// Which categories are accessories (the rest, except laptops, are spare parts)
const ACCESSORY_ICONS = ['bag', 'mouse', 'fan', 'hub', 'headset'];
const isAccessory = (categoryName) => ACCESSORY_ICONS.includes(categoryIcon(categoryName));

const { categories } = await layoutReady;

$('#categories').innerHTML = categories.map((c) => `
  <a class="category-tile" href="/products.html?categoryId=${c.id}">
    <span class="icon">${icon(categoryIcon(c.name), 28)}</span>
    <strong>${escapeHtml(c.name)}</strong>
    <span>${c.productCount} product${c.productCount === 1 ? '' : 's'}</span>
  </a>`).join('');

const laptops = categories.find((c) => c.name.toLowerCase().includes('laptop'));
if (laptops) $('#laptops-link').href = `/products.html?categoryId=${laptops.id}`;

try {
  const [laptopPage, newest] = await Promise.all([
    laptops ? api(`/api/products?categoryId=${laptops.id}&pageSize=4&sort=price_desc`) : { items: [] },
    api('/api/products?pageSize=50&sort=newest'),
  ]);
  $('#laptops').innerHTML = laptopPage.items.map(productCard).join('') || '<p class="muted">No laptops yet.</p>';
  const others = newest.items.filter((p) => p.categoryId !== laptops?.id);
  $('#parts').innerHTML = others.filter((p) => !isAccessory(p.categoryName)).slice(0, 8).map(productCard).join('');
  $('#accessories').innerHTML = others.filter((p) => isAccessory(p.categoryName)).slice(0, 8).map(productCard).join('')
    || '<p class="muted">No accessories yet.</p>';
} catch (err) {
  $('#laptops').innerHTML = `<p class="notice notice-danger">${escapeHtml(err.message)}</p>`;
  $('#parts').innerHTML = '';
  $('#accessories').innerHTML = '';
}
