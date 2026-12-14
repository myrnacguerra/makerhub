// Settings for the App Store / Google Play version of Pick a Pic.
// The README in this folder explains where each value comes from.

// Google AdMob. Until you have your own IDs these are Google's official TEST
// IDs: they show "Test Ad" banners and earn nothing. Replace them (and the
// app IDs in ios/App/App/Info.plist and android/app/src/main/AndroidManifest.xml)
// with your own before you publish, then set testing to false.
export const ADS = {
  testing: true,
  ios: { interstitial: 'ca-app-pub-3940256099942544/4411468910' },
  android: { interstitial: 'ca-app-pub-3940256099942544/1033173712' },
  minSecondsBetween: 120, // never more than one ad every 2 minutes
};

// RevenueCat (handles the "Unlock Pro forever" purchase on both stores).
// Paste your public SDK keys from RevenueCat › Project settings › API keys.
export const STORE = {
  keys: {
    ios: 'appl_REPLACE_ME',
    android: 'goog_REPLACE_ME',
  },
  productId: 'pickapic_pro_forever', // the same ID in App Store Connect and Google Play
  entitlement: 'pro',                // the entitlement name in RevenueCat
  fallbackPrice: '$12.99',
};

// Colors people can give a frame (besides its original colors and "any color").
// Free users can recolor the free frames too.
export const COLORS = [
  ['#FFD400', 'Yellow'], ['#FF8A3D', 'Orange'], ['#E63946', 'Red'], ['#FF5FA2', 'Pink'],
  ['#F7C6D4', 'Blush'], ['#8E5CF7', 'Purple'], ['#C7B8FF', 'Lilac'], ['#2F5BEA', 'Blue'],
  ['#4FC3F7', 'Sky'], ['#00A896', 'Teal'], ['#3DDC97', 'Mint'], ['#C9A227', 'Gold'],
  ['#EADBC2', 'Cream'], ['#FFFFFF', 'White'], ['#0B0B0B', 'Black'],
];

// Frames anyone can use for free. All the others need Pro.
export const FREE_FRAMES = ['pop', 'noir', 'dotstrip'];

// Public pages (hosted free on your GitHub Pages site).
export const LINKS = {
  privacy: 'https://myrnacguerra.github.io/makerhub/privacy.html',
  terms: 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/',
  support: 'https://myrnacguerra.github.io/makerhub/support.html',
};
