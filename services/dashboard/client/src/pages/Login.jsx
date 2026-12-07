// The sign-in card, centred over the backdrop as Discord's is. `refused`: the cookie's account was let in once and no
// longer is
export default function Login({ refused = false }) {
    return (
        <div className="login">
            <div className="login-card">
                <img className="login-logo" src="/xeadev.png" alt="" />
                <h1>{refused ? 'No access' : 'Welcome back!'}</h1>
                <p>{refused ? 'This Roblox account isn\'t let into the dashboard any more.' : 'Sign in with your Roblox account.'}</p>
                <a className="button brand large block" href="/auth/login">{refused ? 'Sign in with another account' : 'Sign in with Roblox'}</a>
                <p className="login-small">Only people the dashboard's owner has let in can sign in.</p>
            </div>
        </div>
    );
}
