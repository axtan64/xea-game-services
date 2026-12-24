require('dotenv').config();

const PORT = process.env.PORT || 3001;

const express = require('express');
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');

const app = express();

app.use('/slots', express.json({ limit: '4mb' }));
app.use(express.json());

const swaggerOptions = require('./swagger-options');
const swaggerSpec = swaggerJsdoc(swaggerOptions);

// Swagger UI setup
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.use('/docs.json', (req, res) => res.json(swaggerSpec)); // For gateway documentation aggregation

const gameContext = require('./middleware/gameContext');

// Routes
const userRouter = require('./api/user');
const giftsRouter = require('./api/gifts');
const likesRouter = require('./api/likes');
const slotsRouter = require('./api/slots');
const partiesRouter = require('./api/parties');
const globalEventsRouter = require('./api/globalEvents');
const leaderboardsRouter = require('./api/leaderboards');
const remindersRouter = require('./api/reminders');
const reportsRouter = require('./api/reports');
const { startReminderSender } = require('./lib/reminderSender');

app.use(gameContext);
app.use('/gifts', giftsRouter); // mounted before '/' - userRouter's /:userId would otherwise swallow it
app.use('/likes', likesRouter); // mounted before '/' - userRouter's /:userId would otherwise swallow it
app.use('/slots', slotsRouter); // likewise
app.use('/parties', partiesRouter); // likewise
app.use('/global-events', globalEventsRouter); // likewise
app.use('/leaderboards', leaderboardsRouter); // likewise
app.use('/reminders', remindersRouter); // likewise
app.use('/reports', reportsRouter); // likewise
app.use('/', userRouter);

app.listen(PORT, () => {
    console.log(`Users server running on port ${PORT}`);
    startReminderSender();
});