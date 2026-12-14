// Everything that talks to the phone: sharing/saving, ads, the Pro purchase,
// haptics and the status bar. In a normal browser (for testing) each part
// falls back to a web version or does nothing.
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { AdMob, AdmobConsentStatus } from '@capacitor-community/admob';
import { Purchases } from '@revenuecat/purchases-capacitor';
import { Preferences } from '@capacitor/preferences';
import { ADS, STORE } from './config.js';

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform(); // 'ios' | 'android' | 'web'
const dev = !isNative && new URLSearchParams(location.search).has('dev');

// ---------- saved settings ----------
// Saved in the phone's own app storage (not the web view's), so choices stay
// until the person changes them or deletes the app.
export async function loadSaved(key, fallback) {
  try {
    const { value } = await Preferences.get({ key });
    if (value != null) return JSON.parse(value);
    // first run after an update: bring over anything saved the old way
    const old = localStorage.getItem(key);
    if (old != null) {
      await Preferences.set({ key, value: old });
      return JSON.parse(old);
    }
  } catch (e) {
    console.warn('load', key, e);
  }
  return fallback;
}

export function save(key, value) {
  return Preferences.set({ key, value: JSON.stringify(value) }).catch((e) => console.warn('save', key, e));
}

// ---------- app chrome ----------
export async function initChrome() {
  if (!isNative) return;
  try { await StatusBar.setStyle({ style: Style.Dark }); } catch { /* not on every device */ }
  try { await SplashScreen.hide(); } catch { /* already hidden */ }
}

export function tap() {
  if (isNative) Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
}

// ---------- save / share ----------
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Opens the share sheet (Save Image, AirDrop, Messages, Instagram...). */
export async function shareBlob(blob, name) {
  if (isNative) {
    const { uri } = await Filesystem.writeFile({ path: name, data: await blobToBase64(blob), directory: Directory.Cache });
    try {
      await Share.share({ files: [uri], dialogTitle: 'Save or share' });
      return true;
    } catch (e) {
      if (/cancel/i.test(String(e?.message || e))) return false;
      throw e;
    }
  }
  const file = new File([blob], name, { type: blob.type });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
      return true;
    }
  } catch (e) {
    if (e.name === 'AbortError') return false;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}

// ---------- Pro (one-time purchase) ----------
const PRO_KEY = 'pap.pro';
export const pro = {
  active: false,      // set from the saved copy at start, then from the store
  price: STORE.fallbackPrice,
  ready: false,       // the store answered
  available: false,   // purchases can be made on this device
};
const proListeners = new Set();
export const onProChange = (fn) => proListeners.add(fn);

function setPro(on) {
  on = !!on;
  save(PRO_KEY, on);
  if (pro.active === on) return;
  pro.active = on;
  proListeners.forEach((fn) => fn(on));
}

const hasPro = (info) => !!info?.entitlements?.active?.[STORE.entitlement];
let product = null;

/** Pro as last seen, so it works right away (and offline) before the store answers. */
export async function loadPro() {
  const saved = await loadSaved(PRO_KEY, false); // older versions saved the text '1'
  pro.active = saved === true || saved === 1;
}

export async function initStore() {
  if (dev) { pro.ready = pro.available = true; return; }
  const key = STORE.keys[platform];
  if (!isNative || !key || key.includes('REPLACE')) return;
  try {
    await Purchases.configure({ apiKey: key });
    Purchases.addCustomerInfoUpdateListener((info) => setPro(hasPro(info)));
    const { customerInfo } = await Purchases.getCustomerInfo();
    setPro(hasPro(customerInfo));
    const { products } = await Purchases.getProducts({ productIdentifiers: [STORE.productId], type: 'NON_SUBSCRIPTION' });
    product = products?.[0] || null;
    if (product) { pro.price = product.priceString; pro.available = true; }
    pro.ready = true;
    proListeners.forEach((fn) => fn(pro.active));
  } catch (e) {
    console.warn('store', e);
  }
}

/** Returns 'ok', 'cancelled' or 'unavailable'. Throws on other errors. */
export async function buyPro() {
  if (dev) { setPro(true); return 'ok'; }
  if (!product) return 'unavailable';
  try {
    const { customerInfo } = await Purchases.purchaseStoreProduct({ product });
    setPro(hasPro(customerInfo));
    return pro.active ? 'ok' : 'unavailable';
  } catch (e) {
    if (e?.userCancelled || String(e?.code) === '1') return 'cancelled';
    throw e;
  }
}

/** Returns true when a purchase was found and Pro is on again. */
export async function restorePro() {
  if (dev) { setPro(true); return true; }
  if (!pro.ready) return false;
  const { customerInfo } = await Purchases.restorePurchases();
  setPro(hasPro(customerInfo));
  return pro.active;
}

// ---------- ads (free version only) ----------
const ads = { ready: false, loaded: false, last: Date.now() };

export async function initAds() {
  if (!isNative || pro.active) return;
  try {
    let consent = await AdMob.requestConsentInfo();
    if (consent.isConsentFormAvailable && consent.status === AdmobConsentStatus.REQUIRED) {
      consent = await AdMob.showConsentForm();
    }
    if (platform === 'ios') {
      try { await AdMob.requestTrackingAuthorization(); } catch { /* older iOS */ }
    }
    if (consent.canRequestAds === false) return;
    await AdMob.initialize({ initializeForTesting: ADS.testing });
    ads.ready = true;
    loadAd();
  } catch (e) {
    console.warn('ads', e);
  }
}

async function loadAd() {
  if (!ads.ready || ads.loaded || pro.active) return;
  try {
    await AdMob.prepareInterstitial({ adId: ADS[platform].interstitial, isTesting: ADS.testing });
    ads.loaded = true;
  } catch (e) {
    console.warn('ad load', e);
  }
}

/** Shows a full-screen ad between sessions, at most once every 2 minutes. */
export async function maybeShowAd() {
  if (pro.active || !ads.ready) return;
  if (!ads.loaded) { loadAd(); return; }
  if ((Date.now() - ads.last) / 1000 < ADS.minSecondsBetween) return;
  try {
    ads.loaded = false;
    ads.last = Date.now();
    await AdMob.showInterstitial();
  } catch (e) {
    console.warn('ad show', e);
  }
  loadAd();
}

/** Lets people change their ad privacy choice later (required in Europe). */
export async function adPrivacyChoices() {
  if (!isNative) return false;
  try {
    const consent = await AdMob.requestConsentInfo();
    if (consent.privacyOptionsRequirementStatus !== 'REQUIRED') return false;
    await AdMob.showPrivacyOptionsForm();
    return true;
  } catch {
    return false;
  }
}
