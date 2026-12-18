const path = require('node:path');
const express = require('express');

const logger = require('./middlewares/logger');
const notFound = require('./middlewares/not-found');
const errorHandler = require('./middlewares/error-handler');

const pagesRoutes = require('./routes/pages.routes');
const transactionsRoutes = require('./routes/transactions.routes');
const calculatorRoutes = require('./routes/calculator.routes');
const apiRoutes = require('./routes/api.routes');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// 1. Parsers and static files
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 2. Request logger
app.use(logger);

// 3. Routers
app.use('/', pagesRoutes);
app.use('/transactions', transactionsRoutes);
app.use('/calculator', calculatorRoutes);
app.use('/api', apiRoutes);

// 4. 404 and central error handler
app.use(notFound);
app.use(errorHandler);

module.exports = app;
