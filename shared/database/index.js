const { getClient } = require('./client');
const User = require('./models/User');
const Purchase = require('./models/Purchase');
const Game = require('./models/Game');
const GameMembership = require('./models/GameMembership');
const { UnknownStatFieldError } = require('./models/typedStats');
const { MiningPlayerStats, STAT_FIELDS: MINING_STAT_FIELDS, BIG_FIELDS: MINING_BIG_FIELDS } = require('./models/MiningPlayerStats');
const { DonationPlayerStats, STAT_FIELDS: DONATION_STAT_FIELDS } = require('./models/DonationPlayerStats');
const { CutcPlayerStats, STAT_FIELDS: CUTC_STAT_FIELDS } = require('./models/CutcPlayerStats');
const { MalPlayerStats, STAT_FIELDS: MAL_STAT_FIELDS, BIG_FIELDS: MAL_BIG_FIELDS } = require('./models/MalPlayerStats');
const { TrollPlayerStats, STAT_FIELDS: TROLL_STAT_FIELDS } = require('./models/TrollPlayerStats');
const { getColumns } = require('./lib/schemaColumns');
const CutcSaveSlot = require('./models/CutcSaveSlot');
const CutcParty = require('./models/CutcParty');
const CutcSlotAccess = require('./models/CutcSlotAccess');
const CutcGlobalEvent = require('./models/CutcGlobalEvent');
const PlayerReminder = require('./models/PlayerReminder');
const Donation = require('./models/Donation');
const MiningLike = require('./models/MiningLike');
const CutcLike = require('./models/CutcLike');
const Setting = require('./models/Setting');
const DashboardUser = require('./models/DashboardUser');
const DashboardAccount = require('./models/DashboardAccount');
const DashboardAlert = require('./models/DashboardAlert');
const DashboardPushSubscription = require('./models/DashboardPushSubscription');

// Maps slugs (identifiers) to their model and fields. `bigFields` are text columns holding a BigNumber's
// "Layer;Exponent", which the dashboard's saved-data editor takes in that form
const STATS_MODELS_BY_SLUG = {
    mining: { Model: MiningPlayerStats, fields: MINING_STAT_FIELDS, bigFields: MINING_BIG_FIELDS },
    donation: { Model: DonationPlayerStats, fields: DONATION_STAT_FIELDS, bigFields: [] },
    cutc: { Model: CutcPlayerStats, fields: CUTC_STAT_FIELDS, bigFields: [] },
    mal: { Model: MalPlayerStats, fields: MAL_STAT_FIELDS, bigFields: MAL_BIG_FIELDS },
    troll: { Model: TrollPlayerStats, fields: TROLL_STAT_FIELDS, bigFields: [] },
};

// Maps slugs to their game's likes (purely cosmetic, one table per game); a game missing here has none
const LIKE_MODELS_BY_SLUG = {
    mining: MiningLike,
    cutc: CutcLike,
};

module.exports = {
    prisma: getClient(),
    User,
    Purchase,
    Game,
    GameMembership,
    MiningPlayerStats,
    MINING_STAT_FIELDS,
    DonationPlayerStats,
    DONATION_STAT_FIELDS,
    CutcPlayerStats,
    CUTC_STAT_FIELDS,
    MalPlayerStats,
    MAL_STAT_FIELDS,
    TrollPlayerStats,
    TROLL_STAT_FIELDS,
    CutcSaveSlot,
    CutcParty,
    CutcSlotAccess,
    CutcGlobalEvent,
    PlayerReminder,
    Donation,
    MiningLike,
    CutcLike,
    Setting,
    DashboardUser,
    DashboardAccount,
    DashboardAlert,
    DashboardPushSubscription,
    STATS_MODELS_BY_SLUG,
    LIKE_MODELS_BY_SLUG,
    UnknownStatFieldError,
    getColumns,
};