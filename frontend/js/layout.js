// Header + footer shared by every storefront page, and the "Add to cart"
// behaviour of product cards. Each page includes:
//   <header id="site-header"></header> ... <footer id="site-footer"></footer>
//   <script type="module" src="/js/pages/xxx.js"></script>   (which imports this file)
import { api, currentCustomer } from './api.js';
import { $, escapeHtml, icon, toast } from './ui.js';

const LOGO = `<a class="logo" href="/" aria-label="Laptopia home">
  <span class="logo-mark">${icon('laptop', 20)}</span><span>Laptopia<span class="dot">.</span></span></a>`;

function renderHeader(categories) {
  const customer = currentCustomer();
  const q = new URLSearchParams(location.search).get('q') ?? '';
  const activeCategory = new URLSearchParams(location.search).get('categoryId');
  const accountLink = customer
    ? `<a href="/account.html">${icon('user', 20)}<span class="label">${escapeHtml(customer.fullName.split(' ')[0])}</span></a>`
    : `<a href="/login.html">${icon('user', 20)}<span class="label">Log in</span></a>`;

  $('#site-header').outerHTML = `
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="site-header">
      <div class="container header-row">
        ${LOGO}
        <form class="search-form" action="/products.html" role="search">
          <label for="site-search" class="visually-hidden">Search products</label>
          <input id="site-search" name="q" type="search" placeholder="Search laptops, parts, accessories..." value="${escapeHtml(q)}">
          <button class="btn" type="submit" aria-label="Search">${icon('search', 18)}</button>
        </form>
        <nav class="header-nav" aria-label="Account and cart">
          ${accountLink}
          <a class="cart-link" href="/cart.html">${icon('cart', 20)}<span class="label">Cart</span>
            <span class="cart-count" data-cart-count aria-label="items in cart">0</span></a>
        </nav>
      </div>
      <nav class="category-bar" aria-label="Categories">
        <ul class="container">
          <li><a href="/products.html">All products</a></li>
          ${categories.map((c) => `<li><a href="/products.html?categoryId=${c.id}" ${String(c.id) === activeCategory ? 'aria-current="page"' : ''}>${escapeHtml(c.name)}</a></li>`).join('')}
        </ul>
      </nav>
    </header>`;
}

function renderFooter() {
  const footer = $('#site-footer');
  if (!footer) return;
  footer.outerHTML = `
    <footer class="site-footer">
      <div class="container">
        <div class="footer-grid">
          <div>
            <h3>Laptopia</h3>
            <p class="small">Laptops, genuine spare parts (RAM, SSDs, batteries, chargers, screens, keyboards) and accessories (bags, mice, cooling pads, hubs, headsets). Delivered across Egypt.</p>
          </div>
          <div>
            <h3>Shop</h3>
            <ul><li><a href="/products.html">All products</a></li><li><a href="/cart.html">Cart</a></li><li><a href="/order.html">Track an order</a></li></ul>
          </div>
          <div>
            <h3>Help</h3>
            <ul><li><a href="/account.html">My account</a></li><li><a href="/contact.html">Contact support</a></li><li><a href="/credits.html">Image credits</a></li><li><a href="/admin/">Staff login</a></li></ul>
          </div>
        </div>
        <div class="footer-bottom">© ${new Date().getFullYear()} Laptopia. College project. Payments run in test mode.</div>
      </div>
    </footer>`;
}

export async function refreshCartCount(cart) {
  try {
    const data = cart ?? (await api('/api/cart'));
    document.querySelectorAll('[data-cart-count]').forEach((el) => { el.textContent = data.itemCount; });
  } catch { /* the badge is not critical */ }
}

// One click handler for ALL "Add to cart" buttons on the page (event delegation):
// works for buttons that are added to the page later, too.
document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-add-to-cart]');
  if (!button) return;
  button.disabled = true;
  try {
    const cart = await api('/api/cart/items', { method: 'POST', body: { productId: Number(button.dataset.addToCart), quantity: 1 } });
    refreshCartCount(cart);
    toast('Added to cart', 'success');
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    button.disabled = false;
  }
});

window.addEventListener('auth-changed', () => location.reload());

// Build the layout as soon as this module loads.
export const layoutReady = (async () => {
  let categories = [];
  try { categories = await api('/api/categories'); } catch { /* header still works */ }
  renderHeader(categories);
  renderFooter();
  refreshCartCount();
  return { categories };
})();
