// The passes the dashboard can give a player, by game slug. Each `key` is what the game reads in the player's
// ownedProducts, and `productId` its Roblox game pass ID, logged with the grant. They must match the game's own
// list, client/ReplicatedStorage/Resources/Economy/StoreProducts.luau in each (Clean Up The City's Pass products)
const GRANTABLE = {
    cutc: [
        { key: 'DoubleCash', name: '2x Cash', productId: '2093763971' },
        { key: 'BigBag', name: 'Bigger Bag', productId: '2092792067' },
        { key: 'StylePass', name: 'Style Pass', productId: '2093776071' },
        { key: 'BigCity', name: '100-Player City', productId: '2093890026' },
        { key: 'InfiniteSprint', name: 'Infinite Sprint', productId: '2092594329' },
        { key: 'InfiniteBoost', name: 'Infinite Turbo Boost', productId: '2096448273' },
        { key: 'DoubleLuck', name: '2x Luck', productId: '2093650311' },
        { key: 'GliderPass', name: 'Glider', productId: '2094376419' },
        { key: 'InfiniteBag', name: 'Infinite Bag', productId: '2093668838' },
    ],
    // 0 until each pass is made on Roblox
    troll: [
        { key: 'Slap', name: 'Power Slap', productId: '2132467658' },
        { key: 'GiantSlap', name: 'Giant Slap', productId: '2132910520' },
        { key: 'RainbowSlap', name: 'Rainbow Slap', productId: '2130229944' },
        { key: 'Carpet', name: 'Rainbow Carpet', productId: '2132803519' },
        { key: 'Boombox', name: 'Boombox', productId: '2129676118' },
        { key: 'TimeStop', name: 'Time Stopper', productId: '2132908262' },
        { key: 'Freeze', name: 'Freeze Blade', productId: '2130524098' },
        { key: 'GravityGun', name: 'Gravity Gun', productId: '2129700199' },
        { key: 'PhysicsGun', name: 'Physics Gun', productId: '2130254048' },
        { key: 'Bomb', name: 'Bomb', productId: '2130703815' },
        { key: 'Cape', name: 'Invisibility Cape', productId: '2132509433' },
        { key: 'Hyperlaser', name: 'Hyperlaser Gun', productId: '2132341686' },
        { key: 'Hug', name: 'Hug', productId: '2132936400' },
        { key: 'Vip', name: 'VIP', productId: '2128717773' },
        { key: 'Admin', name: 'Admin', productId: '2129948119' },
        { key: 'SuperAdmin', name: 'Super Admin', productId: '2132113945' },
        { key: 'PrimeAdmin', name: 'Prime Admin', productId: '2132618175' },
    ],
};

// The explosives a player keeps in stock, by game slug: each `key` is an id in the player's explosives stat. For
// Clean Up The City, client/ReplicatedStorage/Resources/Explosive/Explosives.luau
const EXPLOSIVES = {
    cutc: [
        { key: 'Dynamite', name: 'Dynamite sticks' },
        { key: 'Nuke', name: 'Nukes' },
    ],
};

function grantable(slug) {
    return GRANTABLE[slug] ?? [];
}

function findGrantable(slug, key) {
    return grantable(slug).find((product) => product.key === key) ?? null;
}

function explosives(slug) {
    return EXPLOSIVES[slug] ?? [];
}

function findExplosive(slug, key) {
    return explosives(slug).find((explosive) => explosive.key === key) ?? null;
}

module.exports = { grantable, findGrantable, explosives, findExplosive };
