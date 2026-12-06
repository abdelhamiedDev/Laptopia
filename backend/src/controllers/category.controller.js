// CONTROLLER = speaks HTTP: reads req, calls the repository, sends res.
const categoryRepository = require('../repositories/category.repository');
const HttpError = require('../utils/httpError');
const { toInt } = require('../utils/validate');

// GET /api/categories
async function list(req, res) {
  res.json(await categoryRepository.findAllActive());
}

// GET /api/categories/:id
async function getById(req, res) {
  const id = toInt(req.params.id, 'id', { min: 1, required: true });
  const category = await categoryRepository.findActiveById(id);
  if (!category) throw new HttpError(404, 'Category not found');
  res.json(category);
}

module.exports = { list, getById };
