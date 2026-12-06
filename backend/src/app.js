// app.js builds the Express application: middleware + routes.
// It does NOT start listening - server.js does that. Keeping them apart
// makes the app easy to test and keeps each file small.
const path = require('path');
const express = require('express');

const categoryRoutes = require('./routes/category.routes');
const productRoutes = require('./routes/product.routes');
const shopRoutes = require('./routes/shop.routes');
const adminRoutes = require('./routes/admin.routes');
const mockGatewayRoutes = require('./gateway/mockGateway.routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
app.disable('x-powered-by'); // don't advertise the framework

// Basic security headers for every response
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// Parse JSON bodies into req.body. We also keep the RAW bytes (req.rawBody)
// because the payment webhook signature is computed on the exact raw text.
app.use(express.json({ limit: '100kb', verify: (req, res, buf) => { req.rawBody = buf; } }));

// API answers are personal and change often (cart, orders): never cache them.
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// ---- API routes ----
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api/categories', categoryRoutes);
app.use('/api/products', productRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', shopRoutes);
app.use('/mock-gateway/api', mockGatewayRoutes);

// Unknown /api/... URL -> JSON 404 (must come after all API routes)
app.use('/api', notFound);

// ---- Frontend ----
// The same server delivers the HTML/CSS/JS files, so the browser and the API
// share one origin (http://localhost:3000) and we need no CORS setup.
app.use(express.static(path.join(__dirname, '..', '..', 'frontend')));

// Error handler must be registered LAST
app.use(errorHandler);

module.exports = app;
