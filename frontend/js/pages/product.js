// FR-05 / FR-08: product details, add to cart. FR-24: reviews.
import { api, currentCustomer } from '../api.js';
import { refreshCartCount } from '../layout.js';
import { $, $$, escapeHtml, formatPrice, formatDate, productImage, stockLabel, stars, toast, spinner, params, showFormError, withBusy, icon } from '../ui.js';

const id = Number(params().get('id'));
const root = $('#product');
root.innerHTML = spinner();

let product;
try {
  if (!Number.isInteger(id) || id < 1) throw new Error('Product not found');
  product = await api(`/api/products/${id}`);
} catch (err) {
  root.innerHTML = `<div class="empty-state"><h1>Product not available</h1><p>${escapeHtml(err.message)}</p><a class="btn" href="/products.html">Browse products</a></div>`;
  throw err;
}

document.title = `${product.name} · Laptopia`;
$('#breadcrumb').innerHTML = `<a href="/">Home</a> / <a href="/products.html?categoryId=${product.categoryId}">${escapeHtml(product.categoryName)}</a> / <span>${escapeHtml(product.name)}</span>`;

const images = product.images.length ? product.images.map((i) => i.url) : [null];
const maxQty = Math.min(product.stockQty, 10);

root.innerHTML = `
  <div class="product-layout">
    <div>
      <div class="gallery-main" id="main-image">${productImage(images[0], product.name, product.categoryName)}</div>
      ${images.length > 1 ? `<div class="gallery-thumbs">${images.map((url, i) => `
        <button type="button" data-image="${i}" aria-label="Show image ${i + 1}" ${i === 0 ? 'aria-current="true"' : ''}>
          <img src="${escapeHtml(url)}" alt=""></button>`).join('')}</div>` : ''}
    </div>
    <div class="product-info">
      <span class="badge">${escapeHtml(product.brand || product.categoryName)}</span>
      <h1 style="margin-top:10px">${escapeHtml(product.name)}</h1>
      <div class="meta">
        <span>SKU: ${escapeHtml(product.sku)}</span>
        ${product.rating.count ? `<span>${stars(product.rating.average)} ${product.rating.average} (${product.rating.count})</span>` : '<span>No reviews yet</span>'}
      </div>
      <div class="price">${formatPrice(product.price)}</div>
      ${stockLabel(product.stockQty)}
      <form class="buy-box" id="buy-form">
        <div><label for="qty">Quantity</label>
          <select id="qty" class="qty-input" ${product.inStock ? '' : 'disabled'}>
            ${Array.from({ length: Math.max(maxQty, 1) }, (_, i) => `<option>${i + 1}</option>`).join('')}
          </select></div>
        <button class="btn btn-lg" type="submit" ${product.inStock ? '' : 'disabled'}>${icon('cart', 18)} Add to cart</button>
      </form>
      ${product.inStock ? '' : '<p class="notice notice-warning">This product is out of stock right now. <a href="/contact.html">Ask us</a> when it will be back.</p>'}
      <h2 style="margin-top:20px">Description</h2>
      <p class="description">${escapeHtml(product.description || 'No description.')}</p>
    </div>
  </div>`;

$$('[data-image]').forEach((button) => button.addEventListener('click', () => {
  $('#main-image').innerHTML = productImage(images[button.dataset.image], product.name, product.categoryName);
  $$('[data-image]').forEach((b) => b.removeAttribute('aria-current'));
  button.setAttribute('aria-current', 'true');
}));

$('#buy-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await withBusy(e.submitter, async () => {
    try {
      const cart = await api('/api/cart/items', { method: 'POST', body: { productId: id, quantity: Number($('#qty').value) } });
      refreshCartCount(cart);
      toast('Added to cart', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  });
});

/* ------------------------------ Reviews ------------------------------ */
$('#reviews-section').hidden = false;

async function loadReviews() {
  const reviews = await api(`/api/products/${id}/reviews`);
  $('#reviews').innerHTML = reviews.length
    ? reviews.map((r) => `
      <article class="review">
        <div>${stars(r.rating)} <strong>${escapeHtml(r.reviewerName)}</strong> <span class="muted small">· ${formatDate(r.createdAt)}</span></div>
        ${r.comment ? `<p style="margin:6px 0 0">${escapeHtml(r.comment)}</p>` : ''}
      </article>`).join('')
    : '<p class="muted">No reviews yet.</p>';
}

async function loadReviewForm() {
  const area = $('#review-form-area');
  if (!currentCustomer()) {
    area.innerHTML = `<p class="muted small">Bought this product? <a href="/login.html?next=${encodeURIComponent(location.pathname + location.search)}">Log in</a> to review it.</p>`;
    return;
  }
  const eligibility = await api(`/api/products/${id}/reviews/eligibility`);
  if (!eligibility.canReview) {
    area.innerHTML = `<p class="muted small">${escapeHtml(eligibility.reason)}${eligibility.review?.status === 'PENDING' ? ' (waiting for moderation)' : ''}.</p>`;
    return;
  }
  area.innerHTML = `
    <form id="review-form" class="card" style="margin-bottom:16px" novalidate>
      <h3>Write a review</h3>
      <fieldset class="rating-input"><legend>Your rating</legend>
        ${[5, 4, 3, 2, 1].map((n) => `<label><input type="radio" name="rating" value="${n}" ${n === 5 ? 'checked' : ''}> ${n} ★</label>`).join('')}
      </fieldset>
      <div class="field"><label for="comment">Comment <span class="muted">(optional)</span></label>
        <textarea id="comment" name="comment" maxlength="2000"></textarea></div>
      <button class="btn" type="submit">Submit review</button>
    </form>`;
  $('#review-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    await withBusy(e.submitter, async () => {
      try {
        const result = await api(`/api/products/${id}/reviews`, {
          method: 'POST',
          body: { rating: Number(form.rating.value), comment: form.comment.value },
        });
        area.innerHTML = `<p class="notice notice-success">${escapeHtml(result.message)}</p>`;
      } catch (err) {
        showFormError(form, err.message);
      }
    });
  });
}

loadReviews().catch(() => { $('#reviews').innerHTML = '<p class="muted">Reviews could not be loaded.</p>'; });
loadReviewForm().catch(() => {});
