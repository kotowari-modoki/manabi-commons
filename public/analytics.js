// ABOUTME: 公開サイトでだけ Google アナリティクスを読みこみ、広告向けの機能は止めます。
// ABOUTME: 測定 ID が空のときと、手元や家庭内での起動では、何も送りません。
(() => {
  const MEASUREMENT_ID = 'G-15TMF29CEV';
  if (!MEASUREMENT_ID || location.hostname !== 'manabi.geeknees.com') return;

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  gtag('js', new Date());
  gtag('config', MEASUREMENT_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });

  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + MEASUREMENT_ID;
  document.head.append(script);
})();
