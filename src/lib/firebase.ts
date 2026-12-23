import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

const LOGIN_HINT_KEY = 'cafepintar_login_hint';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const createProvider = (options?: {
  selectAccount?: boolean;
  loginHint?: string | null;
}) => {
  const p = new GoogleAuthProvider();
  SCOPES.forEach((scope) => p.addScope(scope));
  const params: Record<string, string> = {};
  if (options?.selectAccount) {
    params.prompt = 'select_account';
  } else if (options?.loginHint) {
    params.login_hint = options.loginHint;
  }
  if (Object.keys(params).length > 0) {
    p.setCustomParameters(params);
  }
  return p;
};

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export const getSavedLoginHint = (): string | null => {
  try {
    return localStorage.getItem(LOGIN_HINT_KEY);
  } catch {
    return null;
  }
};

const saveLoginHint = (email: string | null) => {
  try {
    if (email) {
      localStorage.setItem(LOGIN_HINT_KEY, email);
    } else {
      localStorage.removeItem(LOGIN_HINT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
};

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (knownUser: User | null) => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (user.email) saveLoginHint(user.email);
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure(user);
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure(null);
    }
  });
};

export const googleSignIn = async (options?: {
  selectAccount?: boolean;
  loginHint?: string | null;
}): Promise<{
  user: User;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const hint =
      options?.loginHint ?? auth.currentUser?.email ?? getSavedLoginHint();
    const provider = createProvider({
      selectAccount: options?.selectAccount,
      loginHint: hint,
    });
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Tidak dapat memperoleh token akses Google Sheets.');
    }
    cachedAccessToken = credential.accessToken;
    if (result.user.email) saveLoginHint(result.user.email);
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const googleSignInIdentityOnly = async (): Promise<User> => {
  const identityProvider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, identityProvider);
  return result.user;
};

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const logout = async (): Promise<void> => {
  await auth.signOut();
  cachedAccessToken = null;
  saveLoginHint(null);
};
