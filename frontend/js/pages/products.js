// FR-05 / FR-06 / FR-07: browse, search and filter.
// The filters live in the URL (?q=...&categoryId=...), so a search result can
// be bookmarked or shared, and the browser Back button works.
import { api } from '../api.js';
import { layoutReady } from '../layout.js';
import { $, escapeHtml, productCard, spinner, params } from '../ui.js';

const form = $('#filter-form');
const FIELDS = ['q', 'categoryId', 'brand', 'minPrice', 'maxPrice', 'sort'];

const { categories } = await layoutReady;
$('#f-category').insertAdjacentHTML('beforeend',
  categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join(''));

try {
  const brands = await api('/api/products/brands');
  $('#f-brand').insertAdjacentHTML('beforeend',
    brands.map((b) => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join(''));
} catch { /* the brand filter is optional */ }

// URL -> form fields
function fillForm() {
  const p = params();
  for (const name of FIELDS) {
    const el = form.elements[name] ?? $('#f-sort');
    if (el) el.value = p.get(name) ?? (name === 'sort' ? 'newest' : '');
  }
}

async function load() {
  const p = params();
  const results = $('#results');
  results.innerHTML = spinner();
  $('#pagination').innerHTML = '';

  const category = categories.find((c) => String(c.id) === p.get('categoryId'));
  const title = p.get('q') ? `Results for "${p.get('q')}"` : category?.name ?? 'All products';
  $('#results-title').textContent = title;
  $('#crumb').textContent = title;
  document.title = `${title} · Laptopia`;

  try {
    const data = await api(`/api/products?${p.toString()}`);
    $('#result-count').textContent = `${data.total} product${data.total === 1 ? '' : 's'}`;
    results.innerHTML = data.items.length
      ? data.items.map(productCard).join('')
      : `<div class="empty-state" style="grid-column:1/-1"><h2>No products found</h2><p>Try another keyword or clear the filters.</p></div>`;
    renderPagination(data.page, data.totalPages);
  } catch (err) {
    results.innerHTML = `<p class="notice notice-danger" style="grid-column:1/-1">${escapeHtml(err.message)}</p>`;
  }
}

function renderPagination(page, totalPages) {
  if (totalPages <= 1) return;
  $('#pagination').innerHTML = Array.from({ length: totalPages }, (_, i) => i + 1)
    .map((n) => `<button class="btn btn-secondary btn-sm" data-page="${n}" ${n === page ? 'aria-current="page"' : ''}>${n}</button>`)
    .join('');
}

// form fields -> URL, then reload results
function navigate(extra = {}) {
  const p = new URLSearchParams();
  for (const name of FIELDS) {
    const value = (form.elements[name] ?? $('#f-sort')).value.trim();
    if (value && !(name === 'sort' && value === 'newest')) p.set(name, value);
  }
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  history.pushState(null, '', `?${p.toString()}`);
  load();
}

form.addEventListener('submit', (e) => { e.preventDefault(); navigate(); });
form.addEventListener('reset', () => setTimeout(() => navigate(), 0));
$('#f-sort').addEventListener('change', () => navigate());
$('#f-category').addEventListener('change', () => navigate());
$('#f-brand').addEventListener('change', () => navigate());
$('#pagination').addEventListener('click', (e) => {
  const button = e.target.closest('[data-page]');
  if (!button) return;
  navigate({ page: button.dataset.page });
  window.scrollTo({ top: 0 });
});
window.addEventListener('popstate', () => { fillForm(); load(); });

// Mobile: show / hide the filters
const toggle = $('.filters-toggle');
toggle.addEventListener('click', () => {
  const collapsed = $('#filters').classList.toggle('collapsed');
  toggle.setAttribute('aria-expanded', String(!collapsed));
  toggle.textContent = collapsed ? 'Show' : 'Hide';
});

fillForm();
load();
