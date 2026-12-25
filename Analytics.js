
/* =====================================
   BlueTo Weather - Google Analytics 4
===================================== */

// Google Analytics Measurement ID
const GA_MEASUREMENT_ID = "G-58G8JXHS29";

if (
  GA_MEASUREMENT_ID &&
  /^G-[A-Z0-9]+$/.test(GA_MEASUREMENT_ID)
) {
  const script = document.createElement("script");

  script.async = true;
  script.src =
    "https://www.googletagmanager.com/gtag/js?id=" +
    encodeURIComponent(GA_MEASUREMENT_ID);

  document.head.appendChild(script);

  window.dataLayer = window.dataLayer || [];

  function gtag() {
    window.dataLayer.push(arguments);
  }

  window.gtag = gtag;

  gtag("js", new Date());
  gtag("config", GA_MEASUREMENT_ID);
}
