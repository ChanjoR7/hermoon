export const IS_PHONE_BUILD = import.meta.env.MODE === 'phone';
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
/** Where to find the browser's own "add to Home Screen". Null when there's nothing to do. */
export const installSteps = () => !IS_PHONE_BUILD || isInstalled() ? null
  : isIOS ? 'In Safari, tap Share, then Add to Home Screen.' : 'In Chrome, tap ⋮, then Add to Home screen.';
