// bada.seal visit counter: sends only page name, source, and whether this is today's first visit.
(function () {
  try {
    var me = document.currentScript;
    var page = (me && me.getAttribute("data-p")) || "home";
    var q = new URLSearchParams(location.search).get("src");
    var src = q === "dm" || q === "insta" ? q : /instagram\.com/.test(document.referrer) ? "insta" : "direct";
    var day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    var first = true;
    try {
      first = localStorage.getItem("bs_seen") !== day;
      localStorage.setItem("bs_seen", day);
    } catch (e) {}
    var body = JSON.stringify({ p: page, s: src, u: first });
    var url = "https://bada-seal-insta.badaseal777.workers.dev/hit";
    if (navigator.sendBeacon) navigator.sendBeacon(url, body);
    else fetch(url, { method: "POST", body: body, keepalive: true });
  } catch (e) {}
})();
