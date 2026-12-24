import { useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login.jsx';
import Home from './pages/Home.jsx';
import Announce from './pages/Announce.jsx';
import Players from './pages/Players.jsx';
import PlayerDetail from './pages/PlayerDetail.jsx';
import Moderation from './pages/Moderation.jsx';
import Cities from './pages/Cities.jsx';
import Purchases from './pages/Purchases.jsx';
import Reports from './pages/Reports.jsx';
import Servers from './pages/Servers.jsx';
import Games from './pages/Games.jsx';
import Settings from './pages/Settings.jsx';
import People from './pages/People.jsx';
import Account from './pages/Account.jsx';
import Shell from './Shell.jsx';
import { Dots } from './components.jsx';
import { GameProvider } from './games.jsx';
import { MeContext, canSeeArea } from './me.jsx';
import { ConfirmProvider, TooltipLayer } from './ui.jsx';

export default function App() {
    const [me, setMe] = useState(null); // null = still loading

    useEffect(() => {
        fetch('/auth/me')
            .then((r) => r.json())
            .then(setMe)
            .catch(() => setMe({ authenticated: false }));
    }, []);

    if (me === null) {
        return (
            <div className="splash">
                <img className="splash-logo" src="/xeadev.png" alt="" />
                <Dots />
            </div>
        );
    }

    if (!me.authenticated) {
        return (
            <>
                <Routes>
                    <Route path="*" element={<Login refused={Boolean(me.refused)} />} />
                </Routes>
                <TooltipLayer />
            </>
        );
    }

    return (
        <MeContext.Provider value={me}>
            <GameProvider>
                <ConfirmProvider>
                    <Shell profile={me}>
                        <Routes>
                            <Route path="/" element={<Home />} />
                            <Route path="/announce" element={<Announce profile={me} />} />
                            <Route path="/players" element={<Players />} />
                            <Route path="/players/:userId" element={<PlayerDetail />} />
                            <Route path="/moderation" element={<Moderation />} />
                            <Route path="/reports" element={<Reports />} />
                            <Route path="/cities" element={<Cities />} />
                            <Route path="/servers" element={<Servers />} />
                            <Route path="/purchases" element={<Purchases />} />
                            {me.isOwner ? <Route path="/games" element={<Games />} /> : null}
                            {me.isOwner ? <Route path="/settings" element={<Settings />} /> : null}
                            {me.isOwner ? <Route path="/people" element={<People />} /> : null}
                            {canSeeArea(me, 'account') ? <Route path="/account" element={<Account />} /> : null}
                            <Route path="*" element={<Navigate to="/" replace />} />
                        </Routes>
                    </Shell>
                    <TooltipLayer />
                </ConfirmProvider>
            </GameProvider>
        </MeContext.Provider>
    );
}
