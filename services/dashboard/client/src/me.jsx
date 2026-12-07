import { createContext, useContext } from 'react';

// Who is signed in and what they may see (/auth/me): { userId, name, username, picture, isOwner, rank, games, areas }.
// Pages read it only to leave out what would be refused; the server checks every request itself
export const MeContext = createContext(null);

export const useMe = () => useContext(MeContext);

// Whether the signed-in person may see a page that isn't a game's ('account'), as server/lib/access.js decides
export const canSeeArea = (me, area) => Boolean(me?.isOwner || me?.areas?.includes(area));
